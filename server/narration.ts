import { assertSceneQuality } from "../shared/quality.ts";
import type { Scene } from "../shared/scene.ts";
import type { NarrationClip, NarrationResponse } from "../shared/narration.ts";
import { isLoopbackBaseURL } from "../shared/providers.ts";
import { getNarrationProviderConfig, NarrationSetupError } from "./narrationProvider.ts";
import type { NarrationProviderConfig } from "./narrationProvider.ts";

const MAX_AUDIO_BYTES = 12 * 1024 * 1024;

export class NarrationAIError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "NarrationAIError";
    this.status = status;
  }
}

function requiredProvider(config?: NarrationProviderConfig): NarrationProviderConfig {
  const resolved = config || getNarrationProviderConfig();
  if (!resolved) {
    throw new NarrationSetupError("No narration provider is configured. Open AI Connection → Narration to add a separate key.", 503);
  }
  return resolved;
}

function safeProviderError(body: string, apiKey: string): string {
  const redacted = apiKey ? body.split(apiKey).join("[redacted]") : body;
  return redacted.replace(/[\r\n\t]+/g, " ").slice(0, 240);
}

function endpoint(baseURL: string, suffix: string): string {
  return baseURL.endsWith(suffix) ? baseURL : `${baseURL}${suffix}`;
}

function authHeaders(config: NarrationProviderConfig): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!config.apiKey) return headers;
  if (config.authStyle === "bearer") headers.Authorization = `Bearer ${config.apiKey}`;
  else if (config.authStyle === "api-key") headers["api-key"] = config.apiKey;
  else if (config.authStyle === "xi-api-key") headers["xi-api-key"] = config.apiKey;
  else headers["x-goog-api-key"] = config.apiKey;
  return headers;
}

function requestDetails(config: NarrationProviderConfig, text: string): { url: string; body: unknown } {
  if (config.apiStyle === "gemini-interactions") {
    return {
      url: endpoint(config.baseURL, "/interactions"),
      body: {
        model: config.model,
        input: [{ type: "user_input", content: [{ type: "text", text }] }],
        response_format: { type: "audio", mime_type: "audio/wav" },
        generation_config: { speech_config: [{ voice: config.voice }] },
        store: false,
        stream: false,
      },
    };
  }
  if (config.apiStyle === "gemini-generate") {
    return {
      url: endpoint(config.baseURL, `/models/${encodeURIComponent(config.model)}:generateContent`),
      body: {
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voice } } },
        },
      },
    };
  }
  if (config.apiStyle === "elevenlabs") {
    const formats = { wav: "wav_24000", mp3: "mp3_44100_32", opus: "opus_48000_32" } as const;
    const outputFormat = formats[config.responseFormat as keyof typeof formats];
    if (!outputFormat) throw new NarrationSetupError("Choose WAV, MP3, or Opus for ElevenLabs narration");
    return {
      url: `${endpoint(config.baseURL, `/text-to-speech/${encodeURIComponent(config.voice)}`)}?output_format=${outputFormat}`,
      body: { text, model_id: config.model },
    };
  }
  return {
    url: endpoint(config.baseURL, "/audio/speech"),
    body: {
      model: config.model,
      input: text,
      voice: config.voice,
      response_format: config.responseFormat,
    },
  };
}

function wavFromPcm(data: Uint8Array, sampleRate: number): Uint8Array {
  if (data.length < 2 || data.length % 2 !== 0 || sampleRate < 8000 || sampleRate > 96000) {
    throw new NarrationAIError("The narration provider returned invalid raw PCM audio", 502);
  }
  const wav = new Uint8Array(44 + data.length);
  const view = new DataView(wav.buffer);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) wav[offset + index] = text.charCodeAt(index);
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + data.length, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, data.length, true);
  wav.set(data, 44);
  return wav;
}

function decodeBase64(value: unknown): Uint8Array {
  if (typeof value !== "string" || !value || value.length > MAX_AUDIO_BYTES * 2) {
    throw new NarrationAIError("The narration provider returned no usable audio data", 502);
  }
  try {
    return new Uint8Array(Buffer.from(value, "base64"));
  } catch {
    throw new NarrationAIError("The narration provider returned invalid base64 audio", 502);
  }
}

function findGeminiAudio(payload: unknown, interactions: boolean): { data: Uint8Array; mimeType: string } {
  const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  if (interactions) {
    const direct = root.output_audio && typeof root.output_audio === "object"
      ? root.output_audio as Record<string, unknown>
      : null;
    if (direct?.data) return { data: decodeBase64(direct.data), mimeType: String(direct.mime_type || "audio/wav") };
    const steps = Array.isArray(root.steps) ? root.steps : Array.isArray(root.outputs) ? root.outputs : [];
    for (const step of steps) {
      if (!step || typeof step !== "object") continue;
      const content = (step as Record<string, unknown>).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (!part || typeof part !== "object") continue;
        const item = part as Record<string, unknown>;
        if (item.type === "audio" && item.data) {
          return { data: decodeBase64(item.data), mimeType: String(item.mime_type || "audio/wav") };
        }
      }
    }
  } else {
    const candidates = Array.isArray(root.candidates) ? root.candidates : [];
    for (const candidate of candidates) {
      const content = candidate && typeof candidate === "object" ? (candidate as Record<string, unknown>).content : null;
      const parts = content && typeof content === "object" && Array.isArray((content as Record<string, unknown>).parts)
        ? (content as Record<string, unknown>).parts as unknown[]
        : [];
      for (const part of parts) {
        const inline = part && typeof part === "object" ? (part as Record<string, unknown>).inlineData : null;
        if (inline && typeof inline === "object" && (inline as Record<string, unknown>).data) {
          const item = inline as Record<string, unknown>;
          return { data: decodeBase64(item.data), mimeType: String(item.mimeType || "audio/l16") };
        }
      }
    }
  }
  throw new NarrationAIError("The Gemini response contained no audio. Check the model, voice, and API version.", 502);
}

function defaultMimeType(config: NarrationProviderConfig): string {
  if (config.responseFormat === "wav") return "audio/wav";
  if (config.responseFormat === "mp3") return "audio/mpeg";
  if (config.responseFormat === "opus") return "audio/ogg";
  if (config.responseFormat === "flac") return "audio/flac";
  return "audio/aac";
}

export async function synthesizeNarrationClip(
  providerConfig: NarrationProviderConfig,
  text: string,
  signal?: AbortSignal,
): Promise<NarrationClip> {
  const config = requiredProvider(providerConfig);
  if (!config.apiKey && !isLoopbackBaseURL(config.baseURL)) {
    throw new NarrationSetupError("No separate narration API key is configured", 503);
  }
  const details = requestDetails(config, text);
  let response: Response;
  try {
    const timeout = AbortSignal.timeout(isLoopbackBaseURL(config.baseURL) ? 120_000 : 60_000);
    response = await fetch(details.url, {
      method: "POST",
      headers: authHeaders(config),
      body: JSON.stringify(details.body),
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      const cancelled = new Error("Narration generation cancelled");
      cancelled.name = "AbortError";
      throw cancelled;
    }
    const message = error instanceof Error && error.name === "TimeoutError"
      ? "The narration provider timed out"
      : "The narration provider could not be reached";
    throw new NarrationAIError(message, 502);
  }

  if (!response.ok) {
    const body = safeProviderError(await response.text(), config.apiKey);
    const status = response.status === 401 || response.status === 429 ? response.status : 502;
    throw new NarrationAIError(`Narration provider returned ${response.status}${body ? `: ${body}` : ""}`, status);
  }

  let data: Uint8Array;
  let mimeType = response.headers.get("content-type")?.split(";")[0].trim() || defaultMimeType(config);
  if (config.apiStyle === "gemini-interactions" || config.apiStyle === "gemini-generate") {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new NarrationAIError("The narration provider returned an invalid JSON envelope", 502);
    }
    const audio = findGeminiAudio(payload, config.apiStyle === "gemini-interactions");
    data = audio.data;
    const rawMimeType = audio.mimeType;
    mimeType = rawMimeType.split(";")[0].trim();
    const pcm = /audio\/l16|audio\/pcm|application\/octet-stream/i.test(mimeType)
      || !(data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46);
    if (config.apiStyle === "gemini-generate" && pcm) {
      const rateMatch = /rate=(\d+)/i.exec(rawMimeType);
      // GenerateContent commonly returns headerless 24 kHz mono PCM; RIFF responses stay untouched.
      data = wavFromPcm(data, rateMatch ? Number(rateMatch[1]) : 24000);
      mimeType = "audio/wav";
    }
    const completeRiffWave = data.length >= 12
      && data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46
      && data[8] === 0x57 && data[9] === 0x41 && data[10] === 0x56 && data[11] === 0x45;
    if (config.responseFormat === "wav" && !completeRiffWave) {
      throw new NarrationAIError("The Gemini response was not a complete RIFF/WAVE file. Check the model, API version, and audio format.", 502);
    }
  } else {
    data = new Uint8Array(await response.arrayBuffer());
  }

  if (data.length === 0 || data.length > MAX_AUDIO_BYTES) {
    throw new NarrationAIError("The narration provider returned empty or oversized audio", 502);
  }
  return { beatId: "", data: Buffer.from(data).toString("base64"), mimeType: mimeType || defaultMimeType(config) };
}

export async function testNarrationConnection(config: NarrationProviderConfig): Promise<{ provider: string; model: string }> {
  const clip = await synthesizeNarrationClip(config, "CreVid narration connection test.");
  if (!clip.data) throw new NarrationAIError("The narration provider returned empty audio", 502);
  return { provider: config.providerName, model: config.model };
}

export async function generateNarration(
  scene: Scene,
  provider?: NarrationProviderConfig,
  signal?: AbortSignal,
): Promise<NarrationResponse> {
  const config = requiredProvider(provider);
  assertSceneQuality(scene);
  const clips: NarrationClip[] = [];
  for (const beat of scene.beats) {
    if (signal?.aborted) {
      const cancelled = new Error("Narration generation cancelled");
      cancelled.name = "AbortError";
      throw cancelled;
    }
    const clip = await synthesizeNarrationClip(config, beat.narration, signal);
    clips.push({ ...clip, beatId: beat.id });
  }
  return { clips, provider: config.providerName, model: config.model };
}
