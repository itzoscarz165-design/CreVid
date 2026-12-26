import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  DEFAULT_PROVIDER_ID,
  getProviderPreset,
  isLoopbackBaseURL,
  normalizeBaseURL,
  PROVIDER_PRESETS,
} from "../shared/providers.ts";
import type { ProviderDraft } from "../shared/providers.ts";

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, "..");
const providerIds = new Set(PROVIDER_PRESETS.map((preset) => preset.id));
const apiStyles = ["openai-chat", "gemini-generate"] as const;
const authStyles = ["bearer", "api-key", "x-goog-api-key"] as const;
const tokenFields = ["max_tokens", "max_completion_tokens"] as const;
const responseFormats = ["json_object", "prompt-only"] as const;
const temperatureModes = ["default", "omit"] as const;
const reasoningEfforts = ["default", "none", "low", "medium", "high"] as const;

export const providerDraftSchema = z
  .object({
    provider: z.string().trim().min(1).max(40).refine((value) => providerIds.has(value), "Choose a supported provider preset or Custom"),
    baseURL: z.string().trim().min(1, "Enter the provider base URL").max(600),
    model: z.string().trim().min(1, "Enter the exact model identifier").max(200),
    apiKey: z.string().max(512, "The API key is too long").optional().default(""),
    apiStyle: z.enum(apiStyles).default("openai-chat"),
    authStyle: z.enum(authStyles).default("bearer"),
    tokenField: z.enum(tokenFields).default("max_tokens"),
    responseFormat: z.enum(responseFormats).default("json_object"),
    temperatureMode: z.enum(temperatureModes).default("default"),
    reasoningEffort: z.enum(reasoningEfforts).default("default"),
  })
  .strict();

const storedProviderSchema = providerDraftSchema.extend({
  version: z.literal(1),
  providerName: z.string().min(1).max(80),
  apiKey: z.string().max(512).default(""),
});

export interface ProviderConfig extends ProviderDraft {
  apiKey: string;
  providerName: string;
  source: "local" | "environment";
}

interface CandidateConfig extends ProviderDraft {
  apiKey: string;
  providerName: string;
}

export class ProviderSetupError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ProviderSetupError";
    this.status = status;
  }
}

function configPath(): string {
  return process.env.CREVID_PROVIDER_CONFIG || path.join(root, ".crevid", "provider.json");
}

function validateBaseURL(value: string): string {
  const baseURL = normalizeBaseURL(value);
  let url: URL;
  try {
    url = new URL(baseURL);
  } catch {
    throw new ProviderSetupError("Enter a valid base URL, without /chat/completions");
  }
  const loopback = isLoopbackBaseURL(baseURL);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new ProviderSetupError("Remote providers require HTTPS. HTTP is allowed only for loopback servers.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ProviderSetupError("The base URL cannot contain credentials, query parameters, or a fragment");
  }
  return baseURL;
}

function validateCompatibility(candidate: ProviderDraft): void {
  if (candidate.apiStyle === "gemini-generate" && candidate.reasoningEffort !== "default") {
    throw new ProviderSetupError("OpenAI-style reasoning effort cannot be used with native Gemini GenerateContent. Set Reasoning effort to Provider default.");
  }
}

function parseDraft(input: unknown): CandidateConfig {
  const parsed = providerDraftSchema.parse(input);
  const preset = getProviderPreset(parsed.provider);
  const baseURL = validateBaseURL(parsed.baseURL);
  const custom = parsed.provider === "custom";
  const candidate: CandidateConfig = {
    provider: parsed.provider,
    providerName: custom ? "Custom provider" : preset.name,
    baseURL,
    model: parsed.model,
    apiKey: parsed.apiKey.trim(),
    apiStyle: custom ? parsed.apiStyle : preset.apiStyle,
    authStyle: custom ? parsed.authStyle : preset.authStyle,
    tokenField: custom ? parsed.tokenField : preset.tokenField,
    responseFormat: custom ? parsed.responseFormat : preset.responseFormat,
    temperatureMode: custom ? parsed.temperatureMode : preset.temperatureMode,
    reasoningEffort: custom ? parsed.reasoningEffort : preset.reasoningEffort,
  };
  validateCompatibility(candidate);
  return candidate;
}

function environmentEnum<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? value as T : undefined;
}

function environmentConfig(): ProviderConfig | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim() || "";
  const requestedProvider = process.env.OPENAI_PROVIDER?.trim() || "";
  const requested = PROVIDER_PRESETS.find((preset) => preset.id === requestedProvider);
  const configuredBaseURL = process.env.OPENAI_BASE_URL?.trim() || requested?.baseURL || "";
  if (!apiKey && !(configuredBaseURL && isLoopbackBaseURL(configuredBaseURL))) return null;

  const baseURL = normalizeBaseURL(configuredBaseURL || "https://api.openai.com/v1");
  const matched = requested || PROVIDER_PRESETS.find((preset) => preset.baseURL && normalizeBaseURL(preset.baseURL) === baseURL);
  const candidate = parseDraft({
    provider: matched?.id || "custom",
    baseURL,
    model: process.env.OPENAI_MODEL?.trim() || matched?.model || "gpt-4o-mini",
    apiKey,
    apiStyle: environmentEnum(process.env.OPENAI_API_STYLE, apiStyles) || matched?.apiStyle || "openai-chat",
    authStyle: environmentEnum(process.env.OPENAI_AUTH_STYLE, authStyles) || matched?.authStyle || "bearer",
    tokenField: environmentEnum(process.env.OPENAI_TOKEN_FIELD, tokenFields) || matched?.tokenField || "max_tokens",
    responseFormat: environmentEnum(process.env.OPENAI_RESPONSE_FORMAT, responseFormats) || matched?.responseFormat || "json_object",
    temperatureMode: environmentEnum(process.env.OPENAI_TEMPERATURE_MODE, temperatureModes) || matched?.temperatureMode || "default",
    reasoningEffort: environmentEnum(process.env.OPENAI_REASONING_EFFORT, reasoningEfforts) || matched?.reasoningEffort || "default",
  });
  const config: ProviderConfig = {
    ...candidate,
    providerName: matched?.name || "Environment provider",
    apiStyle: environmentEnum(process.env.OPENAI_API_STYLE, apiStyles) || candidate.apiStyle,
    authStyle: environmentEnum(process.env.OPENAI_AUTH_STYLE, authStyles) || candidate.authStyle,
    tokenField: environmentEnum(process.env.OPENAI_TOKEN_FIELD, tokenFields) || candidate.tokenField,
    responseFormat: environmentEnum(process.env.OPENAI_RESPONSE_FORMAT, responseFormats) || candidate.responseFormat,
    temperatureMode: environmentEnum(process.env.OPENAI_TEMPERATURE_MODE, temperatureModes) || candidate.temperatureMode,
    reasoningEffort: environmentEnum(process.env.OPENAI_REASONING_EFFORT, reasoningEfforts) || candidate.reasoningEffort,
    source: "environment",
  };
  validateCompatibility(config);
  return config;
}

function readLocalConfig(): ProviderConfig | null {
  let raw: string;
  try {
    raw = readFileSync(configPath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new ProviderSetupError("CreVid could not read the saved AI connection", 500);
  }

  try {
    const parsed = storedProviderSchema.parse(JSON.parse(raw));
    validateBaseURL(parsed.baseURL);
    validateCompatibility(parsed);
    return {
      provider: parsed.provider,
      providerName: parsed.providerName,
      baseURL: normalizeBaseURL(parsed.baseURL),
      model: parsed.model,
      apiKey: parsed.apiKey,
      apiStyle: parsed.apiStyle,
      authStyle: parsed.authStyle,
      tokenField: parsed.tokenField,
      responseFormat: parsed.responseFormat,
      temperatureMode: parsed.temperatureMode,
      reasoningEffort: parsed.reasoningEffort,
      source: "local",
    };
  } catch {
    throw new ProviderSetupError("The saved AI connection is invalid. Open AI Connection and replace it with a new key.", 500);
  }
}

export function getProviderConfig(): ProviderConfig | null {
  return environmentConfig() || readLocalConfig();
}

export function getDemoProviderSettings() {
  const preset = getProviderPreset(DEFAULT_PROVIDER_ID);
  return {
    mode: "demo" as const,
    model: null,
    provider: null,
    providerName: null,
    baseURL: null,
    keySource: null,
    keyConfigured: false,
    keyRequired: true,
    apiStyle: preset.apiStyle,
    authStyle: preset.authStyle,
    tokenField: preset.tokenField,
    responseFormat: preset.responseFormat,
    temperatureMode: preset.temperatureMode,
    reasoningEffort: preset.reasoningEffort,
  };
}

export function getPublicProviderSettings() {
  const config = getProviderConfig();
  if (!config) return getDemoProviderSettings();
  return {
    mode: "live" as const,
    model: config.model,
    provider: config.provider,
    providerName: config.providerName,
    baseURL: config.baseURL,
    keySource: config.source,
    keyConfigured: Boolean(config.apiKey),
    keyRequired: !isLoopbackBaseURL(config.baseURL),
    apiStyle: config.apiStyle,
    authStyle: config.authStyle,
    tokenField: config.tokenField,
    responseFormat: config.responseFormat,
    temperatureMode: config.temperatureMode,
    reasoningEffort: config.reasoningEffort,
  };
}

function resolveCandidate(candidate: CandidateConfig, existing: ProviderConfig | null): CandidateConfig {
  const destinationChanged = Boolean(existing && (
    existing.provider !== candidate.provider
    || existing.baseURL !== candidate.baseURL
    || existing.apiStyle !== candidate.apiStyle
    || existing.authStyle !== candidate.authStyle
  ));
  if (destinationChanged && !candidate.apiKey && !isLoopbackBaseURL(candidate.baseURL)) {
    throw new ProviderSetupError("Enter the API key again when changing the provider, API style, authentication, or base URL");
  }
  const apiKey = candidate.apiKey || (existing && !destinationChanged ? existing.apiKey : "");
  if (!apiKey && !isLoopbackBaseURL(candidate.baseURL)) {
    throw new ProviderSetupError("Enter an API key for this remote provider");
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
    throw new ProviderSetupError("CreVid could not save the AI connection on this computer", 500);
  }
}

function existingForReplacement(candidate: CandidateConfig): ProviderConfig | null {
  try {
    return readLocalConfig();
  } catch (error) {
    if (candidate.apiKey || isLoopbackBaseURL(candidate.baseURL)) return null;
    throw error;
  }
}

export function saveProviderConfig(input: unknown): ProviderConfig {
  if (environmentConfig()) {
    throw new ProviderSetupError("This connection is managed by environment variables. Edit .env and restart instead.", 409);
  }
  const candidate = parseDraft(input);
  const config = resolveCandidate(candidate, existingForReplacement(candidate));
  writeLocalConfig(config);
  return { ...config, source: "local" };
}

export function resolveProviderTestConfig(input: unknown): ProviderConfig {
  const submitted = providerDraftSchema.parse(input);
  const candidate = parseDraft(submitted);
  const environment = environmentConfig();
  if (environment) {
    const unchangedDestination = candidate.provider === environment.provider
      && candidate.baseURL === environment.baseURL
      && submitted.apiStyle === environment.apiStyle
      && submitted.authStyle === environment.authStyle;
    if (candidate.apiKey || !unchangedDestination) {
      throw new ProviderSetupError("An environment-managed connection can only be tested with its saved destination", 409);
    }
    // Environment-managed compatibility overrides remain authoritative and read-only.
    return { ...environment, model: candidate.model };
  }
  return { ...resolveCandidate(candidate, existingForReplacement(candidate)), source: "local" };
}

export function deleteProviderConfig(): void {
  if (environmentConfig()) {
    throw new ProviderSetupError("This connection is managed by environment variables. Edit .env and restart instead.", 409);
  }
  try {
    unlinkSync(configPath());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new ProviderSetupError("CreVid could not remove the saved AI connection", 500);
    }
  }
}
