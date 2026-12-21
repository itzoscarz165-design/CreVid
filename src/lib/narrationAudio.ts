import { narrationResponseSchema } from "../../shared/narration.ts";
import type { NarrationClip, NarrationResponse } from "../../shared/narration.ts";
import type { Scene } from "../../shared/scene.ts";

export const NARRATION_SAMPLE_RATE = 48_000;
const START_PADDING_SECONDS = 0.06;
const END_PADDING_SECONDS = 0.16;
const MAX_TEMPO = 2;
const FIT_HEADROOM_SECONDS = 0.12;
const MAX_FLUSH_WINDOWS = 4;

export interface DecodedNarrationClip {
  beatId: string;
  samples: Float32Array;
  sampleRate: number;
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error("Narration export cancelled");
    error.name = "AbortError";
    throw error;
  }
}

export function narrationBase64ToBytes(value: string): Uint8Array {
  const normalized = value.replace(/\s/g, "");
  if (!normalized || normalized.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error("The narration provider returned invalid base64 audio");
  }
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function resampleNarration(samples: Float32Array, sourceRate: number, targetRate = NARRATION_SAMPLE_RATE): Float32Array {
  if (!Number.isFinite(sourceRate) || sourceRate <= 0 || sourceRate > 384_000) throw new Error("Invalid narration sample rate");
  if (sourceRate === targetRate) return new Float32Array(samples);
  const outputLength = Math.max(1, Math.round(samples.length * targetRate / sourceRate));
  const output = new Float32Array(outputLength);
  for (let index = 0; index < outputLength; index += 1) {
    const position = index * sourceRate / targetRate;
    const left = Math.min(Math.floor(position), samples.length - 1);
    const right = Math.min(left + 1, samples.length - 1);
    const fraction = position - left;
    output[index] = samples[left] * (1 - fraction) + samples[right] * fraction;
  }
  return output;
}

/** Remove only digital/near silence at the edges, retaining 40 ms of natural breathing room. */
export function trimNarrationSilence(samples: Float32Array, sampleRate: number, threshold = 0.003): Float32Array {
  let first = -1;
  let last = -1;
  for (let index = 0; index < samples.length; index += 1) {
    if (!Number.isFinite(samples[index])) throw new Error("Narration contains invalid audio samples");
    if (Math.abs(samples[index]) <= threshold) continue;
    if (first < 0) first = index;
    last = index;
  }
  if (first < 0) throw new Error("A narration clip contains only silence");
  const padding = Math.round(sampleRate * 0.04);
  const start = Math.max(0, first - padding);
  const end = Math.min(samples.length, last + padding + 1);
  return samples.slice(start, end);
}

/**
 * WSOLA tempo adjustment without a pitch shift. Drain in bounded windows and return
 * the natural result; never zero-fill or truncate speech to make the duration look right.
 */
export async function stretchNarration(
  samples: Float32Array,
  sampleRate: number,
  tempo: number,
  maximumFrames: number,
): Promise<Float32Array> {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || !Number.isFinite(tempo) || tempo <= 0 || tempo > MAX_TEMPO || maximumFrames < 1 || !samples.length) {
    throw new Error("Narration tempo is outside the supported range");
  }
  const { Stretch, FifoSampleBuffer } = await import("@soundtouchjs/core");
  const stretch = new Stretch({
    sampleRate,
    createBuffers: true,
    sampleBufferFactory: () => new FifoSampleBuffer(),
  });
  stretch.tempo = tempo;
  // The factory above guarantees FIFO buffers; their public interface omits position.
  const inputBuffer = stretch.inputBuffer as InstanceType<typeof FifoSampleBuffer> | null;
  const outputBuffer = stretch.outputBuffer;
  if (!inputBuffer || !outputBuffer) throw new Error("The narration time-stretcher could not allocate audio buffers");

  const stereo = new Float32Array(samples.length * 2);
  for (let index = 0; index < samples.length; index += 1) {
    if (!Number.isFinite(samples[index])) throw new Error("Narration contains invalid audio samples");
    stereo[index * 2] = samples[index];
    stereo[index * 2 + 1] = samples[index];
  }
  const chunks: Float32Array[] = [];
  let totalFrames = 0;
  let consumedBase = 0;
  const drain = () => {
    const frames = outputBuffer.frameCount;
    if (!frames) return;
    const interleaved = new Float32Array(frames * 2);
    // FifoSampleBuffer requires an explicit frame count when extracting.
    outputBuffer.extract(interleaved, 0, frames);
    outputBuffer.receive(frames);
    chunks.push(interleaved);
    totalFrames += frames;
  };
  const putAndProcess = (frames: Float32Array) => {
    // Adding input rewinds FifoSampleBuffer, so preserve its consumed-position delta.
    consumedBase += inputBuffer.position;
    inputBuffer.putSamples(frames);
    stretch.process();
    drain();
  };

  putAndProcess(stereo);
  const requiredConsumption = samples.length + Math.ceil(stretch.sampleReq * 2);
  for (let window = 0; window < MAX_FLUSH_WINDOWS && consumedBase + inputBuffer.position < requiredConsumption; window += 1) {
    putAndProcess(new Float32Array(Math.ceil(stretch.sampleReq) * 2));
  }
  if (consumedBase + inputBuffer.position < requiredConsumption || !totalFrames) {
    throw new Error("The narration time-stretcher could not drain the complete clip");
  }

  const drained = new Float32Array(totalFrames);
  let offset = 0;
  for (const chunk of chunks) {
    const frames = chunk.length / 2;
    for (let index = 0; index < frames; index += 1) drained[offset + index] = chunk[index * 2];
    offset += frames;
  }
  let lastAudible = -1;
  let peak = 0;
  for (let index = 0; index < drained.length; index += 1) {
    const sample = drained[index];
    if (!Number.isFinite(sample)) throw new Error("The narration time-stretcher produced invalid audio");
    peak = Math.max(peak, Math.abs(sample));
    if (Math.abs(sample) > 0.00001) lastAudible = index;
  }
  if (lastAudible < 0 || peak <= 0.00001) throw new Error("The narration time-stretcher produced only silence");
  // Remove flush zeros but retain 40 ms of natural tail, matching silence trimming.
  const naturalFrames = Math.min(drained.length, lastAudible + 1 + Math.round(sampleRate * 0.04));
  const expectedFrames = samples.length / tempo;
  const minimumFrames = Math.max(1, Math.floor(expectedFrames - sampleRate * 0.08));
  if (naturalFrames < minimumFrames) throw new Error("The narration time-stretcher did not preserve the complete clip");
  if (naturalFrames > maximumFrames) throw new Error("Narration still exceeds its beat after time-stretching. Shorten the caption and generate the scene again.");
  return drained.slice(0, naturalFrames);
}

function applyEdgeFades(samples: Float32Array, sampleRate: number): void {
  const fadeIn = Math.min(Math.round(sampleRate * 0.01), Math.floor(samples.length / 2));
  const fadeOut = Math.min(Math.round(sampleRate * 0.03), Math.floor(samples.length / 2));
  for (let index = 0; index < fadeIn; index += 1) samples[index] *= index / fadeIn;
  for (let index = 0; index < fadeOut; index += 1) {
    const target = samples.length - 1 - index;
    samples[target] *= index / fadeOut;
  }
}

/** Mix decoded clips at cumulative, sample-rounded beat boundaries; never overlap adjacent beats. */
export async function mixNarrationClips(
  scene: Scene,
  clips: DecodedNarrationClip[],
  signal?: AbortSignal,
): Promise<Float32Array> {
  const totalFrames = Math.round(scene.duration * NARRATION_SAMPLE_RATE);
  const mix = new Float32Array(totalFrames);
  const byBeat = new Map<string, DecodedNarrationClip>();
  for (const clip of clips) {
    if (byBeat.has(clip.beatId)) throw new Error(`Duplicate narration returned for beat ${clip.beatId}`);
    byBeat.set(clip.beatId, clip);
  }
  const expectedIds = new Set(scene.beats.map((beat) => beat.id));
  for (const id of byBeat.keys()) {
    if (!expectedIds.has(id)) throw new Error(`Narration returned for unknown beat ${id}`);
  }

  let timelineSeconds = 0;
  for (const beat of scene.beats) {
    throwIfCancelled(signal);
    const clip = byBeat.get(beat.id);
    if (!clip) throw new Error(`Narration is missing for beat “${beat.title}”`);
    const beatStart = Math.round(timelineSeconds * NARRATION_SAMPLE_RATE);
    timelineSeconds += beat.duration;
    const beatEnd = Math.round(timelineSeconds * NARRATION_SAMPLE_RATE);
    const startPadding = Math.round(START_PADDING_SECONDS * NARRATION_SAMPLE_RATE);
    const endPadding = Math.round(END_PADDING_SECONDS * NARRATION_SAMPLE_RATE);
    const maximumFrames = beatEnd - beatStart - startPadding - endPadding;
    if (maximumFrames < NARRATION_SAMPLE_RATE * 0.25) throw new Error(`Beat “${beat.title}” is too short for narration`);

    const trimmed = trimNarrationSilence(clip.samples, clip.sampleRate);
    let samples = resampleNarration(trimmed, clip.sampleRate);
    if (samples.length > maximumFrames) {
      const fitFrames = maximumFrames - Math.round(FIT_HEADROOM_SECONDS * NARRATION_SAMPLE_RATE);
      if (fitFrames < NARRATION_SAMPLE_RATE * 0.2) throw new Error(`Beat “${beat.title}” is too short to fit narration safely`);
      const tempo = samples.length / fitFrames;
      if (tempo > MAX_TEMPO) {
        throw new Error(`Narration for “${beat.title}” is too long for its ${beat.duration.toFixed(1)}s beat. Shorten the caption and generate the scene again.`);
      }
      samples = await stretchNarration(samples, NARRATION_SAMPLE_RATE, tempo, maximumFrames);
    }
    throwIfCancelled(signal);
    if (samples.length > maximumFrames) throw new Error(`Narration timing could not be verified for beat “${beat.title}”`);
    applyEdgeFades(samples, NARRATION_SAMPLE_RATE);
    const offset = beatStart + startPadding;
    if (offset + samples.length > beatEnd - endPadding + 1) {
      throw new Error(`Narration timing could not be verified for beat “${beat.title}”`);
    }
    mix.set(samples, offset);
  }

  let peak = 0;
  for (const sample of mix) peak = Math.max(peak, Math.abs(sample));
  if (peak > 0.95) {
    const gain = 0.95 / peak;
    for (let index = 0; index < mix.length; index += 1) mix[index] *= gain;
  }
  return mix;
}

function monoSamples(buffer: AudioBuffer): Float32Array {
  const length = buffer.length;
  const output = new Float32Array(length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) output[index] += data[index] / buffer.numberOfChannels;
  }
  return output;
}

async function decodeClip(clip: NarrationClip, context: OfflineAudioContext): Promise<DecodedNarrationClip> {
  const bytes = narrationBase64ToBytes(clip.data);
  if (bytes.length > 12 * 1024 * 1024) throw new Error("A narration clip is too large to decode");
  let buffer: AudioBuffer;
  try {
    buffer = await context.decodeAudioData(bytes.buffer as ArrayBuffer);
  } catch {
    throw new Error(`The browser could not decode ${clip.mimeType} narration. Choose WAV or MP3 output for this provider.`);
  }
  if (!buffer.length || !buffer.numberOfChannels) throw new Error("A narration clip decoded to empty audio");
  return { beatId: clip.beatId, samples: monoSamples(buffer), sampleRate: buffer.sampleRate };
}

/** Fetch, validate, decode, and mix narration without changing the approved scene or its captions. */
export async function requestAndMixNarration(scene: Scene, signal?: AbortSignal): Promise<Float32Array> {
  throwIfCancelled(signal);
  const response = await fetch("/api/narration/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scene }),
    signal,
  });
  const payload = await response.json() as unknown;
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : "The narration provider could not synthesize this scene";
    throw new Error(message);
  }
  const parsed = narrationResponseSchema.safeParse(payload);
  if (!parsed.success) throw new Error("The narration provider returned an invalid response");
  if (parsed.data.clips.length !== scene.beats.length) throw new Error("Narration was not returned for every scene beat");
  if (typeof OfflineAudioContext === "undefined") throw new Error("This browser cannot decode narration audio. Silent export is still available.");
  throwIfCancelled(signal);
  const context = new OfflineAudioContext(1, NARRATION_SAMPLE_RATE, NARRATION_SAMPLE_RATE);
  const decoded: DecodedNarrationClip[] = [];
  for (const clip of parsed.data.clips) {
    throwIfCancelled(signal);
    decoded.push(await decodeClip(clip, context));
  }
  return mixNarrationClips(scene, decoded, signal);
}

export function narrationResponseProvider(value: unknown): NarrationResponse {
  return narrationResponseSchema.parse(value);
}
