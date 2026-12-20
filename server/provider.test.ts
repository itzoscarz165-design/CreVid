import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { PROVIDER_PRESETS } from "../shared/providers.ts";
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
  "OPENAI_AUTH_STYLE",
  "OPENAI_TOKEN_FIELD",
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
    authStyle: "bearer",
    tokenField: "max_tokens",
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

test("a blank key retains the saved key only for the same destination", () => {
  saveProviderConfig(draft());
  const updated = saveProviderConfig(draft({ apiKey: "", model: "next-model" }));
  assert.equal(updated.apiKey, "test-secret-key");
  assert.equal(updated.model, "next-model");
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
