import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import { DEFAULT_NARRATION_PROVIDER_ID, EMPTY_NARRATION_CONFIG, getNarrationPreset, NARRATION_PRESETS } from "../shared/narration.ts";
import { generateNarration, synthesizeNarrationClip } from "./narration.ts";
import {
  deleteNarrationProviderConfig,
  getNarrationProviderConfig,
  getPublicNarrationSettings,
  saveNarrationProviderConfig,
} from "./narrationProvider.ts";
import type { NarrationProviderConfig } from "./narrationProvider.ts";

const environmentKeys = [
  "CREVID_NARRATION_CONFIG",
  "NARRATION_API_KEY",
  "NARRATION_PROVIDER",
  "NARRATION_BASE_URL",
  "NARRATION_MODEL",
  "NARRATION_VOICE",
  "NARRATION_API_STYLE",
  "NARRATION_AUTH_STYLE",
  "NARRATION_RESPONSE_FORMAT",
  "OPENAI_API_KEY",
] as const;
const originalEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;
let temporaryDirectory = "";

beforeEach(() => {
  for (const key of environmentKeys) delete process.env[key];
  temporaryDirectory = mkdtempSync(path.join(tmpdir(), "crevid-narration-"));
  process.env.CREVID_NARRATION_CONFIG = path.join(temporaryDirectory, "narration.json");
});

afterEach(() => {
  globalThis.fetch = originalFetch;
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
    baseURL: "https://narration.example/v1",
    model: "speech-model",
    voice: "voice-id",
    apiKey: "narration-secret",
    apiStyle: "openai-speech",
    authStyle: "bearer",
    responseFormat: "wav",
    ...overrides,
  };
}

function config(overrides: Record<string, unknown> = {}): NarrationProviderConfig {
  return { ...draft(overrides), apiKey: "narration-secret", providerName: "Mock narration", source: "local" } as NarrationProviderConfig;
}

function audioResponse(bytes = [82, 73, 70, 70, 4, 0, 0, 0]): Response {
  return new Response(new Uint8Array(bytes), { status: 200, headers: { "Content-Type": "audio/wav" } });
}

test("narration presets have unique IDs and safe documentation URLs", () => {
  assert.equal(new Set(NARRATION_PRESETS.map((preset) => preset.id)).size, NARRATION_PRESETS.length);
  for (const preset of NARRATION_PRESETS) {
    assert.ok(preset.docsURL.startsWith("https://"));
    if (preset.baseURL) assert.equal(new URL(preset.baseURL).protocol, "https:");
  }
});

test("narration presets prioritize verified free options and label paid or variable plans", () => {
  const rank: Record<string, number> = { local: 0, free: 1, freemium: 2, paid: 3, varies: 4 };
  const costs = NARRATION_PRESETS.map((preset) => preset.cost);
  assert.deepEqual(costs, [...costs].sort((a, b) => rank[a] - rank[b]));
  assert.equal(NARRATION_PRESETS[0].id, DEFAULT_NARRATION_PROVIDER_ID);
  assert.equal(NARRATION_PRESETS[NARRATION_PRESETS.length - 1].id, "custom");
  const gemini = getNarrationPreset(DEFAULT_NARRATION_PROVIDER_ID);
  assert.equal(gemini.model, "gemini-3.8-flash-lite-tts");
  assert.equal(gemini.apiStyle, "gemini-interactions");
  assert.equal(gemini.cost, "free");
  assert.equal(gemini.status, undefined, "Interactions is GA; v1beta is the required endpoint version");
  assert.match(gemini.costNote, /free-of-charge input and output/);
  assert.equal(getNarrationPreset("groq").responseFormat, "wav");
  assert.equal(getNarrationPreset("groq").cost, "paid");
  assert.equal(getNarrationPreset("elevenlabs").cost, "paid");
  assert.match(getNarrationPreset("elevenlabs").costNote, /not included in free plans/);
  for (const preset of NARRATION_PRESETS) {
    assert.ok(preset.costNote.length > 20, `${preset.id} needs an explicit plan caveat`);
    if (preset.pricingURL) assert.ok(preset.pricingURL.startsWith("https://"));
  }
});

test("the unconfigured public narration defaults match the free-first preset", () => {
  const preset = getNarrationPreset(DEFAULT_NARRATION_PROVIDER_ID);
  const publicSettings = getPublicNarrationSettings();
  assert.equal(publicSettings.configured, false);
  assert.equal(publicSettings.apiStyle, preset.apiStyle);
  assert.equal(publicSettings.authStyle, preset.authStyle);
  assert.equal(publicSettings.responseFormat, preset.responseFormat);
  assert.equal(EMPTY_NARRATION_CONFIG.apiStyle, "gemini-interactions");
  assert.equal(EMPTY_NARRATION_CONFIG.authStyle, "x-goog-api-key");
});

test("current narration presets reject unsupported audio formats before saving", () => {
  assert.throws(
    () => saveNarrationProviderConfig(draft({
      provider: "groq",
      baseURL: "https://api.groq.com/openai/v1",
      model: "canopylabs/orpheus-v1-english",
      voice: "troy",
      responseFormat: "mp3",
    })),
    /WAV only/,
  );
  assert.throws(
    () => saveNarrationProviderConfig(draft({ apiStyle: "gemini-interactions", responseFormat: "mp3" })),
    /Choose WAV for Gemini Interactions narration/,
  );
  assert.equal(getNarrationProviderConfig(), null, "rejected formats must not leave a saved credential");
});

test("narration keys are separate, write-only, and owner-only on disk", () => {
  const saved = saveNarrationProviderConfig(draft());
  assert.equal(saved.apiKey, "narration-secret");
  const file = process.env.CREVID_NARRATION_CONFIG as string;
  assert.equal(existsSync(file), true);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).apiKey, "narration-secret");
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  const publicSettings = getPublicNarrationSettings();
  assert.equal(publicSettings.configured, true);
  assert.equal(publicSettings.keyConfigured, true);
  assert.equal(JSON.stringify(publicSettings).includes("narration-secret"), false);
  deleteNarrationProviderConfig();
  assert.equal(getNarrationProviderConfig(), null);
});

test("a scene-generation key is never a narration fallback", () => {
  process.env.OPENAI_API_KEY = "scene-only-secret";
  assert.equal(getNarrationProviderConfig(), null);
  assert.equal(getPublicNarrationSettings().configured, false);
  process.env.NARRATION_API_KEY = "separate-narration-secret";
  process.env.NARRATION_PROVIDER = "openai";
  const narration = getNarrationProviderConfig();
  assert.equal(narration?.apiKey, "separate-narration-secret");
  assert.notEqual(narration?.apiKey, process.env.OPENAI_API_KEY);
  assert.throws(() => saveNarrationProviderConfig(draft()), /NARRATION_\* environment variables/);
});

test("retained narration keys require re-entry when the destination changes", () => {
  saveNarrationProviderConfig(draft());
  const updated = saveNarrationProviderConfig(draft({ apiKey: "", model: "next-speech-model" }));
  assert.equal(updated.apiKey, "narration-secret");
  assert.throws(() => saveNarrationProviderConfig(draft({ apiKey: "", baseURL: "https://other.example/v1" })), /Enter the narration API key again/);
  deleteNarrationProviderConfig();
  assert.throws(() => saveNarrationProviderConfig(draft({ apiKey: "" })), /separate API key/);
});

test("OpenAI-compatible speech requests use the narration key and editable voice", async () => {
  let requestURL = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestURL = String(input);
    requestInit = init;
    return audioResponse();
  };
  const clip = await synthesizeNarrationClip(config(), "Read this beat.");
  assert.equal(requestURL, "https://narration.example/v1/audio/speech");
  assert.equal((requestInit?.headers as Record<string, string>).Authorization, "Bearer narration-secret");
  const body = JSON.parse(String(requestInit?.body));
  assert.deepEqual(body, { model: "speech-model", input: "Read this beat.", voice: "voice-id", response_format: "wav" });
  assert.equal(Buffer.from(clip.data, "base64").subarray(0, 4).toString(), "RIFF");
});

test("Gemini Interactions uses the current speech shape without storing the prompt", async () => {
  let requestURL = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestURL = String(input);
    requestInit = init;
    return Response.json({ steps: [{ type: "model_output", content: [{ type: "audio", mime_type: "audio/wav", data: Buffer.from([82, 73, 70, 70, 4, 0, 0, 0, 87, 65, 86, 69]).toString("base64") }] }] });
  };
  const clip = await synthesizeNarrationClip(config({ apiStyle: "gemini-interactions", authStyle: "x-goog-api-key", baseURL: "https://generativelanguage.googleapis.com/v1beta" }), "Current Gemini narration.");
  assert.equal(requestURL, "https://generativelanguage.googleapis.com/v1beta/interactions");
  assert.equal((requestInit?.headers as Record<string, string>)["x-goog-api-key"], "narration-secret");
  const body = JSON.parse(String(requestInit?.body));
  assert.equal(body.store, false);
  assert.deepEqual(body.generation_config.speech_config, [{ voice: "voice-id" }]);
  assert.equal(body.response_format.mime_type, "audio/wav");
  assert.equal(body.stream, false, "unary requests return complete WAV rather than raw streaming PCM");
  assert.equal(clip.mimeType, "audio/wav");
  assert.equal(Buffer.from(clip.data, "base64").subarray(0, 4).toString(), "RIFF", "current WAV must not be wrapped a second time");
});

test("Gemini Interactions rejects malformed WAV instead of reporting a false connection success", async () => {
  globalThis.fetch = async () => Response.json({
    steps: [{ type: "model_output", content: [{ type: "audio", mime_type: "audio/wav", data: Buffer.from([1, 0, 2, 0]).toString("base64") }] }],
  });
  await assert.rejects(
    synthesizeNarrationClip(config({ apiStyle: "gemini-interactions", authStyle: "x-goog-api-key" }), "Invalid audio."),
    /not a complete RIFF\/WAVE file/,
  );
});

test("legacy Gemini raw PCM is wrapped as mono WAV with its declared sample rate", async () => {
  globalThis.fetch = async () => Response.json({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/l16;rate=16000", data: Buffer.from([1, 0, 2, 0]).toString("base64") } }] } }],
  });
  const clip = await synthesizeNarrationClip(config({ apiStyle: "gemini-generate", authStyle: "x-goog-api-key" }), "Legacy Gemini narration.");
  const wav = Buffer.from(clip.data, "base64");
  assert.equal(wav.subarray(0, 4).toString(), "RIFF");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.length, 48);
});

test("ElevenLabs uses its voice path, xi-api-key, and output format", async () => {
  let requestURL = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestURL = String(input);
    requestInit = init;
    return new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "audio/mpeg" } });
  };
  await synthesizeNarrationClip(config({ apiStyle: "elevenlabs", authStyle: "xi-api-key", responseFormat: "mp3", voice: "voice/with slash" }), "ElevenLabs narration.");
  assert.equal(requestURL, "https://narration.example/v1/text-to-speech/voice%2Fwith%20slash?output_format=mp3_44100_32");
  assert.equal((requestInit?.headers as Record<string, string>)["xi-api-key"], "narration-secret");
  assert.deepEqual(JSON.parse(String(requestInit?.body)), { text: "ElevenLabs narration.", model_id: "speech-model" });
});

test("provider errors are redacted and beat synthesis preserves scene order", async () => {
  globalThis.fetch = async () => new Response("bad narration-secret key", { status: 401 });
  await assert.rejects(synthesizeNarrationClip(config(), "Private text"), (error: unknown) => {
    assert.equal(error instanceof Error && error.message.includes("narration-secret"), false);
    assert.match(String(error), /\[redacted\]/);
    return true;
  });

  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const inputs: string[] = [];
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    inputs.push(body.input);
    return audioResponse();
  };
  const result = await generateNarration(scene, config());
  assert.deepEqual(inputs, scene.beats.map((beat) => beat.narration));
  assert.deepEqual(result.clips.map((clip) => clip.beatId), scene.beats.map((beat) => beat.id));
});

test("cancelled narration does not start another provider request", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return audioResponse(); };
  const controller = new AbortController();
  controller.abort();
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  await assert.rejects(generateNarration(scene, config(), controller.signal), (error: unknown) => error instanceof Error && error.name === "AbortError");
  assert.equal(calls, 0);
});
