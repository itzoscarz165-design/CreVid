import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { DEFAULT_SETTINGS, settingsSchema } from "../../shared/settings.ts";
import type { Settings } from "../../shared/settings.ts";
import { readSettingsStorage, SETTINGS_STORAGE_KEY, writeSettingsStorage } from "./settingsStorage.ts";

interface SettingsContextValue {
  settings: Settings;
  storageError: string | null;
  updateSettings: (patch: Partial<Settings>) => void;
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => readSettingsStorage());
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [storageError, setStorageError] = useState<string | null>(initial.error);

  useEffect(() => {
    const saved = writeSettingsStorage(settings);
    setStorageError(saved ? null : "Browser storage could not save settings. Changes will last for this tab only.");
  }, [settings]);

  useEffect(() => {
    const synchronize = (event: StorageEvent) => {
      if (event.key !== SETTINGS_STORAGE_KEY) return;
      const next = readSettingsStorage();
      setSettings(next.settings);
      setStorageError(next.error);
    };
    window.addEventListener("storage", synchronize);
    return () => window.removeEventListener("storage", synchronize);
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => settingsSchema.parse({ ...current, ...patch, version: 1 }));
  }, []);

  const resetSettings = useCallback(() => setSettings({ ...DEFAULT_SETTINGS }), []);
  const value = useMemo(() => ({ settings, storageError, updateSettings, resetSettings }), [settings, storageError, updateSettings, resetSettings]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("useSettings must be used inside SettingsProvider");
  return value;
}
