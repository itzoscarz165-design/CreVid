import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { DEFAULT_PROVIDER_ID, getProviderPreset, PROVIDER_PRESETS } from "../shared/providers.ts";
import {
  deleteProviderConfig,
  getProviderConfig,
  getPublicProviderSettings,
  saveProviderConfig,
} from "./provider.ts";

const environmentKeys = [
  "CREVID_PROVIDER_CONFIG",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_MODEL",
  "OPENAI_PROVIDER",
  "OPENAI_API_STYLE",
  "OPENAI_AUTH_STYLE",
  "OPENAI_TOKEN_FIELD",
  "OPENAI_RESPONSE_FORMAT",
  "OPENAI_TEMPERATURE_MODE",
  "OPENAI_REASONING_EFFORT",
] as const;
const originalEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
let temporaryDirectory = "";

beforeEach(() => {
  for (const key of environmentKeys) delete process.env[key];
  temporaryDirectory = mkdtempSync(path.join(tmpdir(), "crevid-provider-"));
  process.env.CREVID_PROVIDER_CONFIG = path.join(temporaryDirectory, "provider.json");
});

afterEach(() => {
  for (const key of environmentKeys) {
    const value = originalEnvironment.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  rmSync(temporaryDirectory, { recursive: true, force: true });
});

function draft(overrides: Record<string, unknown> = {}) {
  return {
    provider: "custom",
    baseURL: "https://provider.example/v1",
    model: "test-model",
    apiKey: "test-secret-key",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    ...overrides,
  };
}

test("provider presets have unique ids and safe remote defaults", () => {
  assert.equal(new Set(PROVIDER_PRESETS.map((preset) => preset.id)).size, PROVIDER_PRESETS.length);
  for (const preset of PROVIDER_PRESETS) {
    if (!preset.baseURL) continue;
    const url = new URL(preset.baseURL);
    assert.ok(url.protocol === "https:" || ["127.0.0.1", "localhost"].includes(url.hostname));
    assert.ok(preset.docsURL.startsWith("https://"));
  }
});

test("local and free options are prioritized while trials, paid APIs, and retired services are labeled honestly", () => {
  const rank: Record<string, number> = { local: 0, free: 1, freemium: 2, paid: 3, varies: 4 };
  const costs = PROVIDER_PRESETS.map((preset) => preset.cost);
  assert.deepEqual(costs, [...costs].sort((a, b) => rank[a] - rank[b]));
  assert.equal(PROVIDER_PRESETS[0].id, "ollama");
  assert.equal(PROVIDER_PRESETS[PROVIDER_PRESETS.length - 1].id, "custom");
  assert.equal(DEFAULT_PROVIDER_ID, "gemini-native");
  assert.equal(getProviderPreset(DEFAULT_PROVIDER_ID).apiStyle, "gemini-generate");
  assert.equal(getProviderPreset(DEFAULT_PROVIDER_ID).authStyle, "x-goog-api-key");
  assert.equal(getProviderPreset(DEFAULT_PROVIDER_ID).temperatureMode, "omit", "current Gemini models deprecate custom temperature");
  assert.equal(getProviderPreset("gemini").temperatureMode, "omit");
  assert.equal(getProviderPreset("openrouter").model, "openrouter/free");
  assert.equal(getProviderPreset("cloudflare").cost, "free");
  assert.equal(getProviderPreset("cerebras").cost, "freemium");
  assert.match(getProviderPreset("cerebras").costNote, /no ongoing free tier/);
  assert.equal(getProviderPreset("mistral").cost, "paid");
  assert.match(getProviderPreset("mistral").costNote, /does not include API usage/);
  assert.equal(PROVIDER_PRESETS.some((preset) => preset.id.includes("github")), false, "retired GitHub Models must not be added");
  for (const preset of PROVIDER_PRESETS) {
    assert.ok(preset.costNote.length > 20, `${preset.id} needs an explicit plan caveat`);
    if (preset.pricingURL) assert.ok(preset.pricingURL.startsWith("https://"));
  }
});

test("local setup saves a write-only key with owner-only file permissions", () => {
  const saved = saveProviderConfig(draft());
  assert.equal(saved.source, "local");
  assert.equal(saved.apiKey, "test-secret-key");
  const publicSettings = getPublicProviderSettings();
  assert.equal(publicSettings.mode, "live");
  assert.equal(publicSettings.keyConfigured, true);
  assert.equal(publicSettings.keySource, "local");
  assert.equal(JSON.stringify(publicSettings).includes("test-secret-key"), false);
  const file = process.env.CREVID_PROVIDER_CONFIG as string;
  assert.equal(JSON.parse(readFileSync(file, "utf8")).apiKey, "test-secret-key");
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
});

test("custom wire compatibility persists without exposing the key and rejects incompatible reasoning", () => {
  const saved = saveProviderConfig(draft({
    apiStyle: "gemini-generate",
    authStyle: "x-goog-api-key",
    responseFormat: "prompt-only",
    temperatureMode: "omit",
  }));
  assert.equal(saved.apiStyle, "gemini-generate");
  assert.equal(saved.authStyle, "x-goog-api-key");
  assert.equal(saved.responseFormat, "prompt-only");
  assert.equal(saved.temperatureMode, "omit");
  const publicSettings = getPublicProviderSettings();
  assert.equal(publicSettings.apiStyle, "gemini-generate");
  assert.equal(publicSettings.responseFormat, "prompt-only");
  assert.equal(JSON.stringify(publicSettings).includes("test-secret-key"), false);
  assert.throws(
    () => saveProviderConfig(draft({ apiKey: "replacement-secret", apiStyle: "gemini-generate", reasoningEffort: "low" })),
    /Provider default/,
  );
  assert.equal(getProviderConfig()?.apiKey, "test-secret-key", "a rejected update must not replace the saved key");
});

test("a blank key retains the saved key only for the same destination", () => {
  saveProviderConfig(draft());
  const updated = saveProviderConfig(draft({ apiKey: "", model: "next-model" }));
  assert.equal(updated.apiKey, "test-secret-key");
  assert.equal(updated.model, "next-model");
  const compatibilityUpdate = saveProviderConfig(draft({ apiKey: "", responseFormat: "prompt-only", temperatureMode: "omit" }));
  assert.equal(compatibilityUpdate.apiKey, "test-secret-key", "non-destination compatibility changes retain the key");
  assert.throws(
    () => saveProviderConfig(draft({ apiKey: "", apiStyle: "gemini-generate" })),
    /Enter the API key again/,
    "changing API style requires the key again",
  );
  assert.throws(
    () => saveProviderConfig(draft({ apiKey: "", baseURL: "https://other.example/v1" })),
    /Enter the API key again/,
  );
  assert.equal(getProviderConfig()?.baseURL, "https://provider.example/v1");
});

test("remote providers require a key and secure transport", () => {
  assert.throws(() => saveProviderConfig(draft({ apiKey: "" })), /Enter an API key/);
  assert.throws(
    () => saveProviderConfig(draft({ baseURL: "http://provider.example/v1" })),
    /Remote providers require HTTPS/,
  );
  assert.throws(
    () => saveProviderConfig(draft({ baseURL: "https://key@provider.example/v1" })),
    /cannot contain credentials/,
  );
});

test("a loopback provider can run without an API key", () => {
  const saved = saveProviderConfig(draft({
    provider: "ollama",
    baseURL: "http://127.0.0.1:11434/v1",
    model: "gpt-oss:20b",
    apiKey: "",
  }));
  assert.equal(saved.apiKey, "");
  const publicSettings = getPublicProviderSettings();
  assert.equal(publicSettings.mode, "live");
  assert.equal(publicSettings.keyRequired, false);
  assert.equal(publicSettings.keyConfigured, false);
});

test("disconnect removes the local key and restores demo mode", () => {
  saveProviderConfig(draft());
  const file = process.env.CREVID_PROVIDER_CONFIG as string;
  assert.equal(existsSync(file), true);
  deleteProviderConfig();
  assert.equal(existsSync(file), false);
  assert.equal(getProviderConfig(), null);
  assert.equal(getPublicProviderSettings().mode, "demo");
});

test("environment configuration takes precedence and cannot be overwritten by the UI", () => {
  saveProviderConfig(draft());
  process.env.OPENAI_API_KEY = "environment-secret";
  process.env.OPENAI_BASE_URL = "https://environment.example/v1";
  process.env.OPENAI_MODEL = "environment-model";
  const config = getProviderConfig();
  assert.equal(config?.source, "environment");
  assert.equal(config?.apiKey, "environment-secret");
  assert.equal(config?.model, "environment-model");
  assert.throws(() => saveProviderConfig(draft()), /managed by environment variables/);
  assert.throws(() => deleteProviderConfig(), /managed by environment variables/);
  const publicSettings = JSON.stringify(getPublicProviderSettings());
  assert.equal(publicSettings.includes("environment-secret"), false);
  assert.equal(publicSettings.includes("test-secret-key"), false);
});

test("environment configuration can select a native preset and keep compatibility overrides authoritative", () => {
  const preset = getProviderPreset("gemini-native");
  process.env.OPENAI_PROVIDER = preset.id;
  process.env.OPENAI_API_KEY = "environment-gemini-secret";
  process.env.OPENAI_BASE_URL = preset.baseURL;
  process.env.OPENAI_MODEL = "environment-gemini-model";
  process.env.OPENAI_TEMPERATURE_MODE = "omit";
  const config = getProviderConfig();
  assert.equal(config?.provider, "gemini-native");
  assert.equal(config?.apiStyle, "gemini-generate");
  assert.equal(config?.authStyle, "x-goog-api-key");
  assert.equal(config?.temperatureMode, "omit");
  assert.equal(config?.reasoningEffort, "default");
  assert.equal(JSON.stringify(getPublicProviderSettings()).includes("environment-gemini-secret"), false);
});

test("version-1 saved configurations without the new fields retain safe backward-compatible defaults", () => {
  const file = process.env.CREVID_PROVIDER_CONFIG as string;
  writeFileSync(file, JSON.stringify({
    version: 1,
    provider: "groq",
    providerName: "GroqCloud",
    baseURL: "https://api.groq.com/openai/v1",
    model: "previously-saved-model",
    apiKey: "legacy-secret",
    authStyle: "bearer",
    tokenField: "max_completion_tokens",
  }));
  const config = getProviderConfig();
  assert.equal(config?.apiStyle, "openai-chat");
  assert.equal(config?.responseFormat, "json_object");
  assert.equal(config?.temperatureMode, "default");
  assert.equal(config?.reasoningEffort, "default");
  assert.equal(config?.apiKey, "legacy-secret");
  assert.equal(JSON.stringify(getPublicProviderSettings()).includes("legacy-secret"), false);
});

test("a corrupt local configuration fails closed and can be replaced with a new key", () => {
  const file = process.env.CREVID_PROVIDER_CONFIG as string;
  writeFileSync(file, JSON.stringify({ apiKey: "do-not-expose" }));
  assert.throws(() => getProviderConfig(), /saved AI connection is invalid/);
  assert.throws(() => getPublicProviderSettings(), /saved AI connection is invalid/);
  const replaced = saveProviderConfig(draft({ apiKey: "replacement-key" }));
  assert.equal(replaced.apiKey, "replacement-key");
  assert.equal(getPublicProviderSettings().mode, "live");
  assert.equal(JSON.stringify(getPublicProviderSettings()).includes("do-not-expose"), false);
});
