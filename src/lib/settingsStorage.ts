import { DEFAULT_SETTINGS, settingsSchema } from "../../shared/settings.ts";
import type { Settings } from "../../shared/settings.ts";

export const SETTINGS_STORAGE_KEY = "crevid:settings:v1";

export interface SettingsReadResult {
  settings: Settings;
  error: string | null;
}

function browserStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readSettingsStorage(storage = browserStorage()): SettingsReadResult {
  if (!storage) return { settings: { ...DEFAULT_SETTINGS }, error: "Browser storage is unavailable. Settings will last for this tab only." };
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (raw === null) return { settings: { ...DEFAULT_SETTINGS }, error: null };
    const parsed = settingsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { settings: { ...DEFAULT_SETTINGS }, error: "Saved settings were invalid, so safe defaults are in use." };
    return { settings: parsed.data, error: null };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, error: "Saved settings could not be read, so safe defaults are in use." };
  }
}

export function writeSettingsStorage(settings: Settings, storage = browserStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsSchema.parse(settings)));
    return true;
  } catch {
    return false;
  }
}
