import { NARRATION_SAMPLE_RATE } from "./narrationAudio.ts";
import type { VideoFormat } from "./videoExport.ts";

export type NarrationAudioCodec = "aac" | "opus";

export interface NarrationAudioEncoderConfig extends AudioEncoderConfig {
  muxerCodec: NarrationAudioCodec;
}

export interface AudioChunkSink {
  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata): void;
}

interface PendingAudioChunk {
  chunk: EncodedAudioChunk;
  meta?: EncodedAudioChunkMetadata;
}

export interface AudioPacketTiming {
  timestamp: number;
  duration: number;
}

export interface NormalizedAudioPacketTiming extends AudioPacketTiming {
  index: number;
}

type AudioSupportCheck = (config: AudioEncoderConfig) => Promise<boolean>;

async function checkAudioConfig(config: AudioEncoderConfig, check?: AudioSupportCheck): Promise<boolean> {
  if (check) return check(config);
  if (typeof AudioEncoder === "undefined") return false;
  const result = await AudioEncoder.isConfigSupported(config);
  return Boolean(result.supported);
}

export async function selectNarrationAudioConfig(
  format: VideoFormat,
  check?: AudioSupportCheck,
): Promise<NarrationAudioEncoderConfig | null> {
  const candidates: { codec: string; muxerCodec: NarrationAudioCodec }[] = format === "mp4"
    ? [{ codec: "mp4a.40.2", muxerCodec: "aac" }, { codec: "opus", muxerCodec: "opus" }]
    : [{ codec: "opus", muxerCodec: "opus" }];
  for (const candidate of candidates) {
    const config: NarrationAudioEncoderConfig = {
      codec: candidate.codec,
      muxerCodec: candidate.muxerCodec,
      sampleRate: NARRATION_SAMPLE_RATE,
      numberOfChannels: 1,
      bitrate: candidate.muxerCodec === "opus" ? 64_000 : 128_000,
    };
    try {
      if (await checkAudioConfig(config, check)) return config;
    } catch {
      // Try the next codec supported by this browser.
    }
  }
  return null;
}

/** Normalize encoder padding to the exact scene timeline and reject gaps or reordered packets. */
export function normalizeAudioPacketTiming(
  packets: AudioPacketTiming[],
  durationSeconds: number,
): NormalizedAudioPacketTiming[] {
  if (!packets.length || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("The audio encoder returned no usable packets");
  }
  const durationUs = Math.round(durationSeconds * 1_000_000);
  const offset = packets[0].timestamp;
  let previousTimestamp = -Infinity;
  const normalized: NormalizedAudioPacketTiming[] = [];
  for (let index = 0; index < packets.length; index += 1) {
    const packet = packets[index];
    if (!Number.isFinite(packet.timestamp) || !Number.isFinite(packet.duration) || packet.duration < 0) {
      throw new Error("The audio encoder returned invalid packet timing");
    }
    if (packet.timestamp < previousTimestamp) throw new Error("The audio encoder returned reordered packets");
    previousTimestamp = packet.timestamp;
    const timestamp = packet.timestamp - offset;
    if (timestamp < 0) throw new Error("The audio encoder returned a negative timeline offset");
    if (timestamp >= durationUs) continue;
    const nextTimestamp = packets[index + 1]?.timestamp - offset;
    const encodedDuration = packet.duration || (Number.isFinite(nextTimestamp) ? nextTimestamp - timestamp : 20_000);
    const end = Math.min(timestamp + encodedDuration, durationUs);
    if (end <= timestamp) continue;
    normalized.push({ index, timestamp, duration: end - timestamp });
  }
  if (!normalized.length || normalized[0].timestamp !== 0) {
    throw new Error("The audio encoder did not start at the scene timeline");
  }
  // Chromium can round an Opus timestamp by one microsecond. Canonicalize only
  // that tiny encoder rounding; real gaps and overlaps still fail closed.
  const timestampToleranceUs = 2;
  for (let index = 1; index < normalized.length; index += 1) {
    const previous = normalized[index - 1];
    const current = normalized[index];
    const previousEnd = previous.timestamp + previous.duration;
    const difference = current.timestamp - previousEnd;
    if (Math.abs(difference) <= timestampToleranceUs) current.timestamp = previousEnd;
    else if (difference > 0) throw new Error("The audio encoder returned a gap in the narration timeline");
    else throw new Error("The audio encoder returned overlapping packets");
  }
  const last = normalized[normalized.length - 1];
  const endingDifference = durationUs - (last.timestamp + last.duration);
  if (Math.abs(endingDifference) <= timestampToleranceUs) last.duration += endingDifference;
  if (last.timestamp + last.duration !== durationUs) {
    throw new Error("The audio encoder did not cover the exact scene duration");
  }
  return normalized;
}

function cancelledError(): Error {
  const error = new Error("Narration export cancelled");
  error.name = "AbortError";
  return error;
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw cancelledError();
}

/** Encode mono PCM as AAC where available, otherwise Opus; submit only a complete normalized track. */
export async function encodeNarrationTrack(
  samples: Float32Array,
  durationSeconds: number,
  config: NarrationAudioEncoderConfig,
  sink: AudioChunkSink,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<NarrationAudioCodec> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") {
    throw new Error("Narrated export requires WebCodecs AudioEncoder and AudioData. Choose silent export instead.");
  }
  const expectedFrames = Math.round(durationSeconds * NARRATION_SAMPLE_RATE);
  if (samples.length !== expectedFrames) throw new Error("Narration samples do not match the exact scene duration");
  const pending: PendingAudioChunk[] = [];
  const normalizedChunks: EncodedAudioChunk[] = [];
  let encoderError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => { pending.push({ chunk, meta }); },
    error: (error) => { encoderError = error instanceof Error ? error : new Error(String(error)); },
  });
  const throwIfEncoderFailed = () => {
    if (encoderError) throw encoderError;
  };

  try {
    const { muxerCodec: _muxerCodec, ...encoderConfig } = config;
    encoder.configure(encoderConfig);
    const packetFrames = 960; // 20 ms at 48 kHz, the native Opus packet interval.
    for (let offset = 0; offset < samples.length; offset += packetFrames) {
      throwIfCancelled(signal);
      throwIfEncoderFailed();
      const count = Math.min(packetFrames, samples.length - offset);
      const pcm = samples.slice(offset, offset + count);
      const data = new AudioData({
        format: "f32-planar",
        sampleRate: NARRATION_SAMPLE_RATE,
        numberOfFrames: count,
        numberOfChannels: 1,
        timestamp: Math.round(offset * 1_000_000 / NARRATION_SAMPLE_RATE),
        data: pcm,
      });
      try {
        encoder.encode(data);
      } finally {
        data.close();
      }
      while (encoder.encodeQueueSize > 4) {
        throwIfCancelled(signal);
        throwIfEncoderFailed();
        await new Promise((resolve) => setTimeout(resolve, 4));
      }
      onProgress?.(Math.min(0.95, (offset + count) / samples.length));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    throwIfCancelled(signal);
    await encoder.flush();
    throwIfCancelled(signal);
    throwIfEncoderFailed();
    const timing = normalizeAudioPacketTiming(pending.map(({ chunk }) => ({
      timestamp: chunk.timestamp,
      duration: chunk.duration ?? 0,
    })), durationSeconds);
    for (const packet of timing) {
      const source = pending[packet.index];
      const bytes = new Uint8Array(source.chunk.byteLength);
      source.chunk.copyTo(bytes);
      const chunk = new EncodedAudioChunk({
        type: source.chunk.type,
        timestamp: packet.timestamp,
        duration: packet.duration,
        data: bytes,
      });
      normalizedChunks.push(chunk);
    }
    const metadata = pending.map((item) => item.meta);
    pending.length = 0;
    for (let index = 0; index < normalizedChunks.length; index += 1) {
      throwIfCancelled(signal);
      sink.addAudioChunk(normalizedChunks[index], metadata[timing[index].index]);
    }
    onProgress?.(1);
    return config.muxerCodec;
  } finally {
    if (encoder.state !== "closed") {
      try { encoder.close(); } catch { /* Preserve the original error. */ }
    }
  }
}
