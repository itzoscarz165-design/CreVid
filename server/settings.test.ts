import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS, settingsSchema } from "../shared/settings.ts";
import { readSettingsStorage, SETTINGS_STORAGE_KEY, writeSettingsStorage } from "../src/lib/settingsStorage.ts";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map<string, string>(Object.entries(initial));
  const storage: Storage = {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  };
  return { storage, values };
}

test("settings defaults preserve the existing director and export behavior", () => {
  const settings = settingsSchema.parse({});
  assert.deepEqual(settings, DEFAULT_SETTINGS);
  assert.equal(settings.version, 1);
  assert.equal(settings.promptHighlight, true);
  assert.equal(settings.promptDiffLayout, "split");
  assert.equal(settings.variantPreview, 0.52);
  assert.equal(settings.brandLogoAutoEnable, true);
  assert.equal(settings.autoplay, true);
  assert.equal(settings.loop, false);
  assert.equal(settings.playbackSpeed, 1);
  assert.equal(settings.captions, true);
  assert.equal(settings.reducedMotion, false);
  assert.equal(settings.safeAreaOverlay, "none");
  assert.equal(settings.exportFormat, "auto");
  assert.equal(settings.exportResolution, 720);
  assert.equal(settings.exportFps, 30);
  assert.equal(settings.exportBitrateMode, "recommended");
  assert.equal(settings.exportBitrateMbps, 6);
  assert.equal(settings.exportCaptions, true);
  assert.equal(settings.exportBatchBoth, false);
});

test("settings validation accepts partial older data and rejects unsafe values or unknown keys", () => {
  const legacy = settingsSchema.parse({ promptDiffLayout: "stacked", exportBatchBoth: true });
  assert.equal(legacy.promptDiffLayout, "stacked");
  assert.equal(legacy.exportBatchBoth, true);
  assert.equal(legacy.variantPreview, DEFAULT_SETTINGS.variantPreview);
  assert.equal(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, playbackSpeed: 2 }).success, false);
  assert.equal(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, variantPreview: 0.2 }).success, false);
  assert.equal(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, exportBitrateMbps: 31 }).success, false);
  assert.equal(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, safeAreaOverlay: "facebook" }).success, false);
  assert.equal(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, unexpected: true }).success, false);
});

test("settings persistence round-trips validated preferences without credentials", () => {
  const { storage, values } = memoryStorage();
  const custom = settingsSchema.parse({
    ...DEFAULT_SETTINGS,
    promptHighlight: false,
    promptDiffLayout: "stacked",
    variantPreview: 0.65,
    autoplay: false,
    loop: true,
    playbackSpeed: 1.5,
    captions: false,
    reducedMotion: true,
    safeAreaOverlay: "reels",
    exportFormat: "webm",
    exportResolution: 1080,
    exportFps: 60,
    exportBitrateMode: "custom",
    exportBitrateMbps: 4.5,
    exportCaptions: false,
    exportBatchBoth: true,
  });
  assert.equal(writeSettingsStorage(custom, storage), true);
  const raw = values.get(SETTINGS_STORAGE_KEY);
  assert.ok(raw);
  assert.equal(raw.includes("apiKey"), false);
  assert.equal(raw.includes("token"), false);
  assert.deepEqual(readSettingsStorage(storage), { settings: custom, error: null });
});

test("settings storage fails closed to defaults and reports unavailable or malformed data", () => {
  const malformed = memoryStorage({ [SETTINGS_STORAGE_KEY]: "not json" });
  const malformedResult = readSettingsStorage(malformed.storage);
  assert.deepEqual(malformedResult.settings, DEFAULT_SETTINGS);
  assert.match(malformedResult.error || "", /could not be read/);

  const invalid = memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ ...DEFAULT_SETTINGS, playbackSpeed: 99 }) });
  const invalidResult = readSettingsStorage(invalid.storage);
  assert.deepEqual(invalidResult.settings, DEFAULT_SETTINGS);
  assert.match(invalidResult.error || "", /invalid/);

  const unavailable = readSettingsStorage(undefined);
  assert.deepEqual(unavailable.settings, DEFAULT_SETTINGS);
  assert.match(unavailable.error || "", /unavailable/);
  assert.equal(writeSettingsStorage(DEFAULT_SETTINGS, undefined), false);

  const thrown: Storage = {
    length: 0,
    clear: () => undefined,
    getItem: () => { throw new Error("denied"); },
    key: () => null,
    removeItem: () => undefined,
    setItem: () => { throw new Error("quota"); },
  };
  assert.match(readSettingsStorage(thrown).error || "", /could not be read/);
  assert.equal(writeSettingsStorage(DEFAULT_SETTINGS, thrown), false);
});
