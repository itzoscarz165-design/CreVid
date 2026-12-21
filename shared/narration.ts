import { z } from "zod";

export type NarrationApiStyle = "openai-speech" | "gemini-interactions" | "gemini-generate" | "elevenlabs";
export type NarrationAuthStyle = "bearer" | "api-key" | "xi-api-key" | "x-goog-api-key";
export type NarrationResponseFormat = "wav" | "mp3" | "opus" | "flac" | "aac";

export interface NarrationPreset {
  id: string;
  name: string;
  baseURL: string;
  baseURLPlaceholder: string;
  model: string;
  modelPlaceholder: string;
  voice: string;
  voicePlaceholder: string;
  docsURL: string;
  keyURL: string;
  apiStyle: NarrationApiStyle;
  authStyle: NarrationAuthStyle;
  responseFormat: NarrationResponseFormat;
  note: string;
  status?: "beta" | "preview" | "legacy";
}

export interface NarrationDraft {
  provider: string;
  baseURL: string;
  model: string;
  voice: string;
  apiKey?: string;
  apiStyle: NarrationApiStyle;
  authStyle: NarrationAuthStyle;
  responseFormat: NarrationResponseFormat;
}

export interface NarrationPublicConfig {
  configured: boolean;
  provider: string | null;
  providerName: string | null;
  baseURL: string | null;
  model: string | null;
  voice: string | null;
  apiStyle: NarrationApiStyle;
  authStyle: NarrationAuthStyle;
  responseFormat: NarrationResponseFormat;
  keySource: "local" | "environment" | null;
  keyConfigured: boolean;
  keyRequired: boolean;
  setupError?: string;
}

export interface NarrationClip {
  beatId: string;
  data: string;
  mimeType: string;
}

export interface NarrationResponse {
  clips: NarrationClip[];
  provider: string;
  model: string;
}

export const narrationClipSchema = z.object({
  beatId: z.string().min(1).max(40),
  data: z.string().min(4).max(16_000_000).regex(/^[A-Za-z0-9+/\s]*={0,2}$/, "Invalid base64 audio"),
  mimeType: z.string().min(3).max(120),
}).strict();

export const narrationResponseSchema = z.object({
  clips: z.array(narrationClipSchema).min(1).max(4),
  provider: z.string().min(1).max(80),
  model: z.string().min(1).max(200),
}).strict();

export const NARRATION_PRESETS: NarrationPreset[] = [
  {
    id: "openai",
    name: "OpenAI Speech",
    baseURL: "https://api.openai.com/v1",
    baseURLPlaceholder: "https://api.openai.com/v1",
    model: "gpt-4o-mini-tts",
    modelPlaceholder: "Speech model available to your key",
    voice: "alloy",
    voicePlaceholder: "Voice available to the selected model",
    docsURL: "https://platform.openai.com/docs/guides/text-to-speech",
    keyURL: "https://platform.openai.com/api-keys",
    apiStyle: "openai-speech",
    authStyle: "bearer",
    responseFormat: "wav",
    note: "Uses /audio/speech. OpenAI has announced these Speech API models for shutdown on 6 January 2027; verify a currently supported model before relying on this preset.",
    status: "legacy",
  },
  {
    id: "groq",
    name: "Groq Text to Speech",
    baseURL: "https://api.groq.com/openai/v1",
    baseURLPlaceholder: "https://api.groq.com/openai/v1",
    model: "canopylabs/orpheus-v1-english",
    modelPlaceholder: "Model available in GroqCloud",
    voice: "troy",
    voicePlaceholder: "Voice available to the selected model",
    docsURL: "https://console.groq.com/docs/text-to-speech",
    keyURL: "https://console.groq.com/keys",
    apiStyle: "openai-speech",
    authStyle: "bearer",
    responseFormat: "wav",
    note: "Uses Groq’s /openai/v1/audio/speech endpoint. Edit the model and voice for other currently available Groq TTS voices.",
  },
  {
    id: "gemini",
    name: "Gemini Interactions TTS",
    baseURL: "https://generativelanguage.googleapis.com/v1beta",
    baseURLPlaceholder: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-3.8-flash-tts",
    modelPlaceholder: "Gemini TTS model",
    voice: "Kore",
    voicePlaceholder: "Prebuilt or custom voice ID",
    docsURL: "https://ai.google.dev/gemini-api/docs/speech-generation",
    keyURL: "https://aistudio.google.com/apikey",
    apiStyle: "gemini-interactions",
    authStyle: "x-goog-api-key",
    responseFormat: "wav",
    note: "Uses the current v1beta Interactions API with store=false and returns WAV audio. This beta API can change; model and voice availability depend on your key.",
    status: "beta",
  },
  {
    id: "gemini-generate",
    name: "Gemini GenerateContent TTS",
    baseURL: "https://generativelanguage.googleapis.com/v1beta",
    baseURLPlaceholder: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-2.5-flash-preview-tts",
    modelPlaceholder: "GenerateContent-compatible TTS model",
    voice: "Kore",
    voicePlaceholder: "Prebuilt voice name",
    docsURL: "https://ai.google.dev/gemini-api/docs/speech-generation",
    keyURL: "https://aistudio.google.com/apikey",
    apiStyle: "gemini-generate",
    authStyle: "x-goog-api-key",
    responseFormat: "wav",
    note: "Compatibility option for older GenerateContent TTS models. Raw 24 kHz PCM responses are wrapped as WAV; use Gemini Interactions for current models.",
    status: "preview",
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs",
    baseURL: "https://api.elevenlabs.io/v1",
    baseURLPlaceholder: "https://api.elevenlabs.io/v1",
    model: "eleven_multilingual_v2",
    modelPlaceholder: "Model available to your account",
    voice: "JBFqnCBsd6RMkjVDRZzb",
    voicePlaceholder: "Voice ID from /v1/voices",
    docsURL: "https://elevenlabs.io/docs/api-reference/text-to-speech/convert",
    keyURL: "https://elevenlabs.io/app/settings/api-keys",
    apiStyle: "elevenlabs",
    authStyle: "xi-api-key",
    responseFormat: "mp3",
    note: "Uses /text-to-speech/{voice_id} with xi-api-key. The voice is an ID, not a display name. Format availability depends on your plan.",
  },
  {
    id: "custom",
    name: "Custom narration gateway",
    baseURL: "",
    baseURLPlaceholder: "https://provider.example/v1",
    model: "",
    modelPlaceholder: "Exact narration model identifier",
    voice: "",
    voicePlaceholder: "Exact voice identifier",
    docsURL: "https://platform.openai.com/docs/api-reference/audio/createSpeech",
    keyURL: "",
    apiStyle: "openai-speech",
    authStyle: "bearer",
    responseFormat: "wav",
    note: "Choose the wire format and authentication header explicitly. CreVid does not assume that a Chat Completions key or endpoint also supports narration.",
  },
];

export function getNarrationPreset(id: string): NarrationPreset {
  return NARRATION_PRESETS.find((preset) => preset.id === id) || NARRATION_PRESETS[NARRATION_PRESETS.length - 1];
}

export function normalizeNarrationBaseURL(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export const EMPTY_NARRATION_CONFIG: NarrationPublicConfig = {
  configured: false,
  provider: null,
  providerName: null,
  baseURL: null,
  model: null,
  voice: null,
  apiStyle: "openai-speech",
  authStyle: "bearer",
  responseFormat: "wav",
  keySource: null,
  keyConfigured: false,
  keyRequired: true,
};
