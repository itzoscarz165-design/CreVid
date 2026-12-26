import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { isLoopbackBaseURL } from "../shared/providers.ts";
import {
  getNarrationPreset,
  NARRATION_PRESETS,
  normalizeNarrationBaseURL,
} from "../shared/narration.ts";
import type {
  NarrationAuthStyle,
  NarrationDraft,
  NarrationPublicConfig,
  NarrationResponseFormat,
  NarrationApiStyle,
} from "../shared/narration.ts";
import { EMPTY_NARRATION_CONFIG } from "../shared/narration.ts";

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, "..");
const providerIds = new Set(NARRATION_PRESETS.map((preset) => preset.id));
const apiStyles = ["openai-speech", "gemini-interactions", "gemini-generate", "elevenlabs"] as const;
const authStyles = ["bearer", "api-key", "xi-api-key", "x-goog-api-key"] as const;
const responseFormats = ["wav", "mp3", "opus", "flac", "aac"] as const;

export const narrationDraftSchema = z
  .object({
    provider: z.string().trim().min(1).max(40).refine((value) => providerIds.has(value), "Choose a supported narration provider or Custom"),
    baseURL: z.string().trim().min(1, "Enter the narration provider base URL").max(600),
    model: z.string().trim().min(1, "Enter the exact narration model").max(200),
    voice: z.string().trim().min(1, "Enter the exact narration voice").max(200),
    apiKey: z.string().max(512, "The API key is too long").optional().default(""),
    apiStyle: z.enum(apiStyles).default("openai-speech"),
    authStyle: z.enum(authStyles).default("bearer"),
    responseFormat: z.enum(responseFormats).default("wav"),
  })
  .strict();

const storedNarrationSchema = narrationDraftSchema.extend({
  version: z.literal(1),
  providerName: z.string().min(1).max(80),
  apiKey: z.string().max(512).default(""),
});

export interface NarrationProviderConfig extends NarrationDraft {
  apiKey: string;
  providerName: string;
  source: "local" | "environment";
}

interface CandidateConfig extends NarrationDraft {
  apiKey: string;
  providerName: string;
}

export class NarrationSetupError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "NarrationSetupError";
    this.status = status;
  }
}

function configPath(): string {
  return process.env.CREVID_NARRATION_CONFIG || path.join(root, ".crevid", "narration.json");
}

function validateBaseURL(value: string): string {
  const baseURL = normalizeNarrationBaseURL(value);
  let url: URL;
  try {
    url = new URL(baseURL);
  } catch {
    throw new NarrationSetupError("Enter a valid narration base URL");
  }
  const loopback = isLoopbackBaseURL(baseURL);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new NarrationSetupError("Remote narration providers require HTTPS. HTTP is allowed only for loopback servers.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new NarrationSetupError("The narration base URL cannot contain credentials, query parameters, or a fragment");
  }
  return baseURL;
}

function validateFormats(candidate: CandidateConfig): void {
  if (candidate.apiStyle === "elevenlabs" && !["wav", "mp3", "opus"].includes(candidate.responseFormat)) {
    throw new NarrationSetupError("ElevenLabs narration supports WAV, MP3, or Opus output in CreVid");
  }
  if (candidate.apiStyle === "gemini-interactions" && candidate.responseFormat !== "wav") {
    throw new NarrationSetupError("Choose WAV for Gemini Interactions narration; CreVid requests unary WAV audio");
  }
  if (candidate.apiStyle === "gemini-generate" && candidate.responseFormat !== "wav") {
    throw new NarrationSetupError("Choose WAV for Gemini GenerateContent narration; CreVid normalizes the audio to WAV");
  }
  if (candidate.provider === "groq" && candidate.responseFormat !== "wav") {
    throw new NarrationSetupError("Current Groq Orpheus narration models support WAV only");
  }
}

function parseDraft(input: unknown): CandidateConfig {
  const parsed = narrationDraftSchema.parse(input);
  const preset = getNarrationPreset(parsed.provider);
  const custom = parsed.provider === "custom";
  const candidate: CandidateConfig = {
    provider: parsed.provider,
    providerName: custom ? "Custom narration provider" : preset.name,
    baseURL: validateBaseURL(parsed.baseURL),
    model: parsed.model,
    voice: parsed.voice,
    apiKey: parsed.apiKey.trim(),
    apiStyle: custom ? parsed.apiStyle : preset.apiStyle,
    authStyle: custom ? parsed.authStyle : preset.authStyle,
    responseFormat: parsed.responseFormat || preset.responseFormat,
  };
  validateFormats(candidate);
  return candidate;
}

function environmentEnum<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? value as T : undefined;
}

function environmentConfig(): NarrationProviderConfig | null {
  const apiKey = process.env.NARRATION_API_KEY?.trim() || "";
  const requestedProvider = process.env.NARRATION_PROVIDER?.trim() || "";
  const matched = NARRATION_PRESETS.find((preset) => preset.id === requestedProvider)
    || NARRATION_PRESETS.find((preset) => preset.baseURL && normalizeNarrationBaseURL(preset.baseURL) === normalizeNarrationBaseURL(process.env.NARRATION_BASE_URL || ""));
  const preset = matched || getNarrationPreset("custom");
  const configuredBaseURL = process.env.NARRATION_BASE_URL?.trim() || preset.baseURL;
  if (!apiKey && !(configuredBaseURL && isLoopbackBaseURL(configuredBaseURL))) return null;

  const candidate = parseDraft({
    provider: matched?.id || "custom",
    baseURL: configuredBaseURL,
    model: process.env.NARRATION_MODEL?.trim() || preset.model,
    voice: process.env.NARRATION_VOICE?.trim() || preset.voice,
    apiKey,
    apiStyle: environmentEnum(process.env.NARRATION_API_STYLE, apiStyles) || preset.apiStyle,
    authStyle: environmentEnum(process.env.NARRATION_AUTH_STYLE, authStyles) || preset.authStyle,
    responseFormat: environmentEnum(process.env.NARRATION_RESPONSE_FORMAT, responseFormats) || preset.responseFormat,
  });
  // Environment-managed custom gateways may explicitly override compatibility fields.
  if (!matched || matched.id === "custom") {
    candidate.apiStyle = environmentEnum(process.env.NARRATION_API_STYLE, apiStyles) || candidate.apiStyle;
    candidate.authStyle = environmentEnum(process.env.NARRATION_AUTH_STYLE, authStyles) || candidate.authStyle;
  }
  return {
    ...candidate,
    providerName: matched?.name || "Environment narration provider",
    source: "environment",
  };
}

function readLocalConfig(): NarrationProviderConfig | null {
  let raw: string;
  try {
    raw = readFileSync(configPath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new NarrationSetupError("CreVid could not read the saved narration connection", 500);
  }
  try {
    const parsed = storedNarrationSchema.parse(JSON.parse(raw));
    const { version: _version, providerName, ...draft } = parsed;
    const candidate = parseDraft(draft);
    return { ...candidate, apiKey: parsed.apiKey, providerName, source: "local" };
  } catch {
    throw new NarrationSetupError("The saved narration connection is invalid. Open AI Connection → Narration and replace it.", 500);
  }
}

export function getNarrationProviderConfig(): NarrationProviderConfig | null {
  return environmentConfig() || readLocalConfig();
}

export function getPublicNarrationSettings(): NarrationPublicConfig {
  try {
    const config = getNarrationProviderConfig();
    if (!config) return { ...EMPTY_NARRATION_CONFIG };
    return {
      configured: true,
      provider: config.provider,
      providerName: config.providerName,
      baseURL: config.baseURL,
      model: config.model,
      voice: config.voice,
      apiStyle: config.apiStyle,
      authStyle: config.authStyle,
      responseFormat: config.responseFormat,
      keySource: config.source,
      keyConfigured: Boolean(config.apiKey),
      keyRequired: !isLoopbackBaseURL(config.baseURL),
    };
  } catch (error) {
    return {
      ...EMPTY_NARRATION_CONFIG,
      setupError: error instanceof Error ? error.message : "The saved narration connection could not be read",
    };
  }
}

function resolveCandidate(candidate: CandidateConfig, existing: NarrationProviderConfig | null): CandidateConfig {
  const destinationChanged = Boolean(existing && (
    existing.provider !== candidate.provider
    || existing.baseURL !== candidate.baseURL
    || existing.apiStyle !== candidate.apiStyle
    || existing.authStyle !== candidate.authStyle
  ));
  if (destinationChanged && !candidate.apiKey && !isLoopbackBaseURL(candidate.baseURL)) {
    throw new NarrationSetupError("Enter the narration API key again when changing the provider or destination");
  }
  const apiKey = candidate.apiKey || (existing && !destinationChanged ? existing.apiKey : "");
  if (!apiKey && !isLoopbackBaseURL(candidate.baseURL)) {
    throw new NarrationSetupError("Enter a separate API key for this narration provider");
  }
  return { ...candidate, apiKey };
}

function writeLocalConfig(config: CandidateConfig): void {
  const file = configPath();
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  const stored = { ...config, version: 1 };
  try {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(temporary, `${JSON.stringify(stored, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    renameSync(temporary, file);
    chmodSync(file, 0o600);
  } catch {
    rmSync(temporary, { force: true });
    throw new NarrationSetupError("CreVid could not save the narration connection on this computer", 500);
  }
}

function existingForReplacement(candidate: CandidateConfig): NarrationProviderConfig | null {
  try {
    return readLocalConfig();
  } catch (error) {
    if (candidate.apiKey || isLoopbackBaseURL(candidate.baseURL)) return null;
    throw error;
  }
}

export function saveNarrationProviderConfig(input: unknown): NarrationProviderConfig {
  if (environmentConfig()) {
    throw new NarrationSetupError("Narration is managed by NARRATION_* environment variables. Edit .env and restart instead.", 409);
  }
  const candidate = parseDraft(input);
  const config = resolveCandidate(candidate, existingForReplacement(candidate));
  writeLocalConfig(config);
  return { ...config, source: "local" };
}

export function resolveNarrationTestConfig(input: unknown): NarrationProviderConfig {
  const candidate = parseDraft(input);
  const environment = environmentConfig();
  if (environment) {
    const unchangedDestination = candidate.provider === environment.provider
      && candidate.baseURL === environment.baseURL
      && candidate.apiStyle === environment.apiStyle
      && candidate.authStyle === environment.authStyle;
    if (candidate.apiKey || !unchangedDestination) {
      throw new NarrationSetupError("Environment-managed narration can only be tested with its saved destination", 409);
    }
    return {
      ...environment,
      model: candidate.model,
      voice: candidate.voice,
      responseFormat: candidate.responseFormat,
    };
  }
  return { ...resolveCandidate(candidate, existingForReplacement(candidate)), source: "local" };
}

export function deleteNarrationProviderConfig(): void {
  if (environmentConfig()) {
    throw new NarrationSetupError("Environment-managed narration cannot be deleted through the UI", 409);
  }
  try {
    unlinkSync(configPath());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new NarrationSetupError("CreVid could not remove the saved narration connection", 500);
    }
  }
}

export function narrationKeyRequired(baseURL: string): boolean {
  return !isLoopbackBaseURL(baseURL);
}

export type { NarrationAuthStyle, NarrationResponseFormat, NarrationApiStyle };
