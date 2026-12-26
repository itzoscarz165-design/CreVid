import { z } from "zod";
import type { ProviderCost } from "./providers.ts";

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
  modelSuggestions?: string[];
  voice: string;
  voicePlaceholder: string;
  docsURL: string;
  keyURL: string;
  pricingURL?: string;
  apiStyle: NarrationApiStyle;
  authStyle: NarrationAuthStyle;
  responseFormat: NarrationResponseFormat;
  cost: ProviderCost;
  costNote: string;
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

export const DEFAULT_NARRATION_PROVIDER_ID = "gemini";

// Verified free-tier options come first. Custom remains last because it is the safe
// fallback for an unknown saved ID. A free label never guarantees account access.
export const NARRATION_PRESETS: NarrationPreset[] = [
  {
    id: "gemini",
    name: "Gemini Interactions TTS",
    baseURL: "https://generativelanguage.googleapis.com/v1beta",
    baseURLPlaceholder: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-3.8-flash-lite-tts",
    modelPlaceholder: "Gemini TTS model available to your key",
    modelSuggestions: ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"],
    voice: "Kore",
    voicePlaceholder: "Prebuilt or custom voice ID",
    docsURL: "https://ai.google.dev/gemini-api/docs/speech-generation",
    keyURL: "https://aistudio.google.com/apikey",
    pricingURL: "https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash-lite-tts",
    apiStyle: "gemini-interactions",
    authStyle: "x-goog-api-key",
    responseFormat: "wav",
    cost: "free",
    costNote: "The gemini-3.8-flash-lite-tts model card lists free-of-charge input and output. Free-tier eligibility, quotas, verification, and model access vary; paid prices change on 1 January 2027.",
    note: "Uses the Generally Available Interactions API on the v1beta endpoint required by Gemini 3.8 TTS. store=false avoids server-side interaction storage; unary requests return WAV. Edit the model for gemini-3.8-flash-tts or another available voice model.",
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
    docsURL: "https://console.groq.com/docs/text-to-speech/orpheus",
    keyURL: "https://console.groq.com/keys",
    pricingURL: "https://console.groq.com/docs/text-to-speech/orpheus#pricing",
    apiStyle: "openai-speech",
    authStyle: "bearer",
    responseFormat: "wav",
    cost: "paid",
    costNote: "The official Orpheus page lists $22 per 1 million characters for English. No standing free TTS quota was verified; check your account before testing.",
    note: "Uses Groq’s /openai/v1/audio/speech endpoint. Current Orpheus models accept WAV only and up to 200 input characters per request. Edit the model and voice for other currently available Groq TTS voices.",
  },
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
    pricingURL: "https://openai.com/api/pricing/",
    apiStyle: "openai-speech",
    authStyle: "bearer",
    responseFormat: "wav",
    cost: "paid",
    costNote: "Usage-based API pricing applies. CreVid does not promise free narration on this provider.",
    note: "Uses /audio/speech. OpenAI has announced these Speech API models for shutdown on 6 January 2027; verify a currently supported model before relying on this preset.",
    status: "legacy",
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
    pricingURL: "https://elevenlabs.io/docs/help-center/technical/how-much-does-it-cost-to-use-the-api",
    apiStyle: "elevenlabs",
    authStyle: "xi-api-key",
    responseFormat: "mp3",
    cost: "paid",
    costNote: "ElevenLabs says API key usage is included in paid plans and not included in free plans; API requests deduct account credits.",
    note: "Uses /text-to-speech/{voice_id} with xi-api-key. The voice is an ID, not a display name. Format availability and commercial usage rights depend on your plan.",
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
    pricingURL: "https://ai.google.dev/gemini-api/docs/billing",
    apiStyle: "gemini-generate",
    authStyle: "x-goog-api-key",
    responseFormat: "wav",
    cost: "varies",
    costNote: "This older preview-model compatibility path has no verified standing free quota in this guide. Prefer current Gemini Interactions Flash-Lite and check your account.",
    note: "Legacy GenerateContent compatibility for older preview TTS models. Headerless raw PCM is wrapped as WAV while RIFF responses stay untouched; use Gemini Interactions for current models.",
    status: "legacy",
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
    cost: "varies",
    costNote: "Cost depends on the gateway. A keyless loopback server can use free local software with hardware/electricity costs; hosted gateways can have free quotas, trials, or paid usage.",
    note: "Choose the wire format and authentication header explicitly. CreVid does not assume that a Chat Completions key or endpoint also supports narration. Local loopback gateways may leave the key blank.",
  },
];

export function getNarrationPreset(id: string): NarrationPreset {
  return NARRATION_PRESETS.find((preset) => preset.id === id) || NARRATION_PRESETS[NARRATION_PRESETS.length - 1];
}

export function normalizeNarrationBaseURL(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

const defaultNarrationPreset = getNarrationPreset(DEFAULT_NARRATION_PROVIDER_ID);

export const EMPTY_NARRATION_CONFIG: NarrationPublicConfig = {
  configured: false,
  provider: null,
  providerName: null,
  baseURL: null,
  model: null,
  voice: null,
  apiStyle: defaultNarrationPreset.apiStyle,
  authStyle: defaultNarrationPreset.authStyle,
  responseFormat: defaultNarrationPreset.responseFormat,
  keySource: null,
  keyConfigured: false,
  keyRequired: true,
};
