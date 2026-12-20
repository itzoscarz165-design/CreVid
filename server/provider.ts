import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  getProviderPreset,
  isLoopbackBaseURL,
  normalizeBaseURL,
  PROVIDER_PRESETS,
} from "../shared/providers.ts";
import type {
  ProviderAuthStyle,
  ProviderDraft,
  ProviderTokenField,
} from "../shared/providers.ts";

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, "..");
const providerIds = new Set(PROVIDER_PRESETS.map((preset) => preset.id));

export const providerDraftSchema = z
  .object({
    provider: z.string().trim().min(1).max(40).refine((value) => providerIds.has(value), "Choose a supported provider preset or Custom"),
    baseURL: z.string().trim().min(1, "Enter the provider base URL").max(600),
    model: z.string().trim().min(1, "Enter the exact model identifier").max(200),
    apiKey: z.string().max(512, "The API key is too long").optional().default(""),
    authStyle: z.enum(["bearer", "api-key"]).default("bearer"),
    tokenField: z.enum(["max_tokens", "max_completion_tokens"]).default("max_tokens"),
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

function parseDraft(input: unknown): CandidateConfig {
  const parsed = providerDraftSchema.parse(input);
  const preset = getProviderPreset(parsed.provider);
  const baseURL = validateBaseURL(parsed.baseURL);
  const custom = parsed.provider === "custom";
  return {
    provider: parsed.provider,
    providerName: custom ? "Custom provider" : preset.name,
    baseURL,
    model: parsed.model,
    apiKey: parsed.apiKey.trim(),
    authStyle: custom ? parsed.authStyle : preset.authStyle,
    tokenField: custom ? parsed.tokenField : preset.tokenField,
  };
}

function environmentEnum<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? value as T : undefined;
}

function environmentConfig(): ProviderConfig | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim() || "";
  const configuredBaseURL = process.env.OPENAI_BASE_URL?.trim() || "";
  if (!apiKey && !(configuredBaseURL && isLoopbackBaseURL(configuredBaseURL))) return null;

  const baseURL = normalizeBaseURL(configuredBaseURL || "https://api.openai.com/v1");
  const matched = PROVIDER_PRESETS.find((preset) => preset.baseURL && normalizeBaseURL(preset.baseURL) === baseURL);
  const candidate = parseDraft({
    provider: matched?.id || "custom",
    baseURL,
    model: process.env.OPENAI_MODEL?.trim() || matched?.model || "gpt-4o-mini",
    apiKey,
    authStyle: environmentEnum(process.env.OPENAI_AUTH_STYLE, ["bearer", "api-key"] as const) || "bearer",
    tokenField: environmentEnum(process.env.OPENAI_TOKEN_FIELD, ["max_tokens", "max_completion_tokens"] as const) || "max_tokens",
  });
  return {
    ...candidate,
    providerName: matched?.name || "Environment provider",
    authStyle: environmentEnum(process.env.OPENAI_AUTH_STYLE, ["bearer", "api-key"] as const) || candidate.authStyle,
    tokenField: environmentEnum(process.env.OPENAI_TOKEN_FIELD, ["max_tokens", "max_completion_tokens"] as const) || candidate.tokenField,
    source: "environment",
  };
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
    return {
      provider: parsed.provider,
      providerName: parsed.providerName,
      baseURL: normalizeBaseURL(parsed.baseURL),
      model: parsed.model,
      apiKey: parsed.apiKey,
      authStyle: parsed.authStyle,
      tokenField: parsed.tokenField,
      source: "local",
    };
  } catch {
    throw new ProviderSetupError("The saved AI connection is invalid. Open AI Connection and replace it with a new key.", 500);
  }
}

export function getProviderConfig(): ProviderConfig | null {
  return environmentConfig() || readLocalConfig();
}

export function getPublicProviderSettings() {
  const config = getProviderConfig();
  if (!config) {
    return {
      mode: "demo" as const,
      model: null,
      provider: null,
      providerName: null,
      baseURL: null,
      keySource: null,
      keyConfigured: false,
      keyRequired: true,
      authStyle: "bearer" as ProviderAuthStyle,
      tokenField: "max_tokens" as ProviderTokenField,
    };
  }
  return {
    mode: "live" as const,
    model: config.model,
    provider: config.provider,
    providerName: config.providerName,
    baseURL: config.baseURL,
    keySource: config.source,
    keyConfigured: Boolean(config.apiKey),
    keyRequired: !isLoopbackBaseURL(config.baseURL),
    authStyle: config.authStyle,
    tokenField: config.tokenField,
  };
}

function resolveCandidate(candidate: CandidateConfig, existing: ProviderConfig | null): CandidateConfig {
  const destinationChanged = Boolean(existing && (
    existing.provider !== candidate.provider
    || existing.baseURL !== candidate.baseURL
    || existing.authStyle !== candidate.authStyle
  ));
  if (destinationChanged && !candidate.apiKey && !isLoopbackBaseURL(candidate.baseURL)) {
    throw new ProviderSetupError("Enter the API key again when changing the provider or base URL");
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
  const candidate = parseDraft(input);
  const environment = environmentConfig();
  if (environment) {
    const unchangedDestination = candidate.provider === environment.provider
      && candidate.baseURL === environment.baseURL
      && candidate.authStyle === environment.authStyle;
    if (candidate.apiKey || !unchangedDestination) {
      throw new ProviderSetupError("An environment-managed connection can only be tested with its saved destination", 409);
    }
    return { ...environment, model: candidate.model, tokenField: candidate.tokenField };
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
