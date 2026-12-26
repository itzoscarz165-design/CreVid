import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleHelp,
  Cloud,
  Download,
  GitCompareArrows,
  Info,
  Keyboard,
  KeyRound,
  Palette,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Type,
  WandSparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { PLAYBACK_SPEEDS, SAFE_AREA_OVERLAYS } from "../../shared/settings.ts";
import type { SafeAreaOverlay } from "../../shared/settings.ts";
import { useSettings } from "../lib/settings.tsx";
import type { ToastMessage } from "../types.ts";

export type SettingsModalName = "guide" | "captions" | "brands" | "variants" | "export" | "api-keys" | "connection" | "narration" | "account" | "standards" | "shortcuts";

interface SettingsTabProps {
  onBack: () => void;
  onOpenModal: (name: SettingsModalName) => void;
  notify: (text: string, type?: ToastMessage["type"]) => void;
  connectionLabel: string;
  narrationLabel: string;
  cloudLabel: string;
}

function Section({ icon: Icon, title, description, children }: { icon: LucideIcon; title: string; description: string; children: ReactNode }) {
  return (
    <section className="settings-section" aria-labelledby={`settings-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      <div className="settings-section-heading"><span><Icon size={17} /></span><div><h2 id={`settings-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{title}</h2><p>{description}</p></div></div>
      <div className="settings-section-body">{children}</div>
    </section>
  );
}

function ToggleField({ id, label, description, checked, onChange }: { id: string; label: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="settings-toggle-field" htmlFor={id}>
      <span><strong>{label}</strong><small>{description}</small></span>
      <input id={id} type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true"><b /></i>
    </label>
  );
}

function SelectField({ id, label, description, value, onChange, children }: { id: string; label: string; description?: string; value: string | number; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className="settings-select-field" htmlFor={id}>
      <span><strong>{label}</strong>{description && <small>{description}</small>}</span>
      <select id={id} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    </label>
  );
}

function RangeField({ id, label, description, value, min, max, step, disabled = false, formatValue, onChange }: { id: string; label: string; description: string; value: number; min: number; max: number; step: number; disabled?: boolean; formatValue: (value: number) => string; onChange: (value: number) => void }) {
  return (
    <label className={`settings-range-field ${disabled ? "disabled" : ""}`} htmlFor={id}>
      <span><strong>{label}</strong><output>{formatValue(value)}</output></span>
      <input id={id} aria-label={label} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} />
      <small>{description}</small>
    </label>
  );
}

const OVERLAY_LABELS: Record<SafeAreaOverlay, string> = {
  none: "Guides off",
  title: "Title safe",
  captions: "Caption safe",
  tiktok: "TikTok",
  reels: "Instagram Reels",
  shorts: "YouTube Shorts",
  youtube: "YouTube",
};

export function SettingsTab({ onBack, onOpenModal, notify, connectionLabel, narrationLabel, cloudLabel }: SettingsTabProps) {
  const { settings, storageError, updateSettings, resetSettings } = useSettings();
  const [confirmReset, setConfirmReset] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section className="settings-tab" aria-labelledby="settings-title">
      <header className="settings-header">
        <div><div className="eyebrow"><Settings2 size={13} /> WORKSPACE PREFERENCES</div><h1 id="settings-title" ref={headingRef} tabIndex={-1}>Settings</h1><p>Defaults for direction, playback, accessibility, and export. Changes save automatically in this browser.</p></div>
        <button type="button" className="secondary-modal-button" onClick={onBack}><ArrowLeft size={14} /> Back to studio</button>
      </header>

      {storageError && <div className="settings-storage-warning" role="alert"><Info size={15} /><span>{storageError}</span></div>}

      <div className="settings-grid">
        <Section icon={WandSparkles} title="Director workflow" description="Prompt review, creative comparisons, and brand defaults.">
          <ToggleField id="setting-prompt-highlight" label="Highlight prompt additions" description="Keep Accept/Revert visible while emphasizing newly added direction." checked={settings.promptHighlight} onChange={(promptHighlight) => updateSettings({ promptHighlight })} />
          <SelectField id="setting-prompt-layout" label="Prompt comparison layout" value={settings.promptDiffLayout} onChange={(promptDiffLayout) => updateSettings({ promptDiffLayout: promptDiffLayout as "split" | "stacked" })}>
            <option value="split">Side by side</option><option value="stacked">Stacked</option>
          </SelectField>
          <RangeField id="setting-variant-preview" label="Variant preview moment" description="The timestamp used for each compact A/B/C preview." value={settings.variantPreview} min={0.25} max={0.75} step={0.01} formatValue={(value) => `${Math.round(value * 100)}%`} onChange={(variantPreview) => updateSettings({ variantPreview })} />
          <ToggleField id="setting-logo-auto" label="Enable logo after upload" description="Newly uploaded logos can start enabled or remain ready to toggle manually." checked={settings.brandLogoAutoEnable} onChange={(brandLogoAutoEnable) => updateSettings({ brandLogoAutoEnable })} />
          <div className="settings-quick-actions">
            <button type="button" onClick={() => onOpenModal("guide")}><CircleHelp size={14} /> Start here & all features <ChevronRight size={12} /></button>
            <button type="button" onClick={() => onOpenModal("captions")}><Type size={14} /> Caption designer <ChevronRight size={12} /></button>
            <button type="button" onClick={() => onOpenModal("brands")}><Palette size={14} /> Brand kits <ChevronRight size={12} /></button>
            <button type="button" onClick={() => onOpenModal("variants")}><GitCompareArrows size={14} /> A/B variants <ChevronRight size={12} /></button>
          </div>
        </Section>

        <Section icon={Play} title="Playback & accessibility" description="Player preferences and accessibility; manual controls stay temporary.">
          <ToggleField id="setting-autoplay" label="Autoplay new scenes" description="For newly created players/scenes. Reduced motion wins; returning to the studio stays paused." checked={settings.autoplay} onChange={(autoplay) => updateSettings({ autoplay })} />
          <ToggleField id="setting-loop" label="Loop by default" description="Repeat playback when a scene reaches its ending." checked={settings.loop} onChange={(loop) => updateSettings({ loop })} />
          <SelectField id="setting-speed" label="Default playback speed" value={settings.playbackSpeed} onChange={(value) => updateSettings({ playbackSpeed: Number(value) })}>
            {PLAYBACK_SPEEDS.map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
          </SelectField>
          <ToggleField id="setting-captions" label="Show captions by default" description="You can still hide or show captions with the player button or C key." checked={settings.captions} onChange={(captions) => updateSettings({ captions })} />
          <ToggleField id="setting-reduced-motion" label="Reduce motion" description="Adds to your operating-system preference; it never overrides a system request for less motion." checked={settings.reducedMotion} onChange={(reducedMotion) => updateSettings({ reducedMotion })} />
          <SelectField id="setting-overlay" label="Default safe-area overlay" description="Guides are preview-only and are never encoded into exports." value={settings.safeAreaOverlay} onChange={(value) => updateSettings({ safeAreaOverlay: value as SafeAreaOverlay })}>
            {SAFE_AREA_OVERLAYS.map((overlay) => <option key={overlay} value={overlay}>{OVERLAY_LABELS[overlay]}</option>)}
          </SelectField>
        </Section>

        <Section icon={Download} title="Export defaults" description="Initial values for a new export dialog; presets can still override them.">
          <SelectField id="setting-export-format" label="Video format" value={settings.exportFormat} onChange={(exportFormat) => updateSettings({ exportFormat: exportFormat as "auto" | "mp4" | "webm" })}>
            <option value="auto">Auto · first supported</option><option value="mp4">MP4</option><option value="webm">WebM</option>
          </SelectField>
          <div className="settings-field-row">
            <SelectField id="setting-export-resolution" label="Resolution" value={settings.exportResolution} onChange={(value) => updateSettings({ exportResolution: Number(value) as 720 | 1080 })}><option value={720}>720p HD</option><option value={1080}>1080p Full HD</option></SelectField>
            <SelectField id="setting-export-fps" label="Frame rate" value={settings.exportFps} onChange={(value) => updateSettings({ exportFps: Number(value) as 30 | 60 })}><option value={30}>30 fps</option><option value={60}>60 fps</option></SelectField>
          </div>
          <SelectField id="setting-bitrate-mode" label="Encoder bitrate" value={settings.exportBitrateMode} onChange={(exportBitrateMode) => updateSettings({ exportBitrateMode: exportBitrateMode as "recommended" | "custom" })}><option value="recommended">Recommended for format</option><option value="custom">Custom default</option></SelectField>
          <RangeField id="setting-export-bitrate" label="Custom bitrate default" description="Used when Custom default is selected. Platform presets keep their own validated bitrate." value={settings.exportBitrateMbps} min={0.5} max={30} step={0.5} disabled={settings.exportBitrateMode !== "custom"} formatValue={(value) => `${value.toFixed(1)} Mbps`} onChange={(exportBitrateMbps) => updateSettings({ exportBitrateMbps })} />
          <ToggleField id="setting-export-captions" label="Include captions by default" description="Burn in the current scene’s caption design unless turned off in the dialog." checked={settings.exportCaptions} onChange={(exportCaptions) => updateSettings({ exportCaptions })} />
          <ToggleField id="setting-export-batch" label="Select both aspect ratios" description="Start new export dialogs with 16:9 and 9:16 selected for batch review." checked={settings.exportBatchBoth} onChange={(exportBatchBoth) => updateSettings({ exportBatchBoth })} />
          <div className="settings-quick-actions"><button type="button" onClick={() => onOpenModal("export")}><Download size={14} /> Open export with these defaults <ChevronRight size={12} /></button></div>
        </Section>

        <Section icon={KeyRound} title="Connections, quality & shortcuts" description="Existing credential and safety controls remain separate from these preferences.">
          <div className="settings-connection-grid">
            <button type="button" onClick={() => onOpenModal("api-keys")}><KeyRound size={15} /><span><strong>API key guide</strong><small>Demo, scene, narration, and cloud requirements</small></span><ChevronRight size={13} /></button>
            <button type="button" onClick={() => onOpenModal("connection")}><Settings2 size={15} /><span><strong>Scene connection</strong><small>{connectionLabel}</small></span><ChevronRight size={13} /></button>
            <button type="button" onClick={() => onOpenModal("narration")}><Settings2 size={15} /><span><strong>Narration connection</strong><small>{narrationLabel}</small></span><ChevronRight size={13} /></button>
            <button type="button" onClick={() => onOpenModal("account")}><Cloud size={15} /><span><strong>Account & cloud</strong><small>{cloudLabel}</small></span><ChevronRight size={13} /></button>
            <button type="button" onClick={() => onOpenModal("standards")}><ShieldCheck size={15} /><span><strong>Quality standards</strong><small>Six gates · always enforced</small></span><ChevronRight size={13} /></button>
            <button type="button" onClick={() => onOpenModal("shortcuts")}><Keyboard size={15} /><span><strong>Keyboard shortcuts</strong><small>Player and workspace reference</small></span><ChevronRight size={13} /></button>
          </div>
          <p className="settings-protection-note"><ShieldCheck size={13} /> Quality gates, scene validation, and provider-key protections cannot be disabled here.</p>
        </Section>
      </div>

      <footer className="settings-footer">
        <div><strong>{storageError ? "Session-only preferences" : "Saved automatically"}</strong><p>{storageError ? "Resolve browser storage access to keep these choices after reload." : "Reset affects preferences only—not projects, brand kits, provider keys, or cloud data."}</p></div>
        {confirmReset ? (
          <div className="settings-reset-confirm" role="alert"><span>Restore every preference to its default?</span><button type="button" className="secondary-modal-button" onClick={() => setConfirmReset(false)}>Cancel</button><button type="button" className="danger-modal-button" onClick={() => { resetSettings(); setConfirmReset(false); notify("Settings restored to defaults", "info"); }}>Reset settings</button></div>
        ) : (
          <button type="button" className="secondary-modal-button" onClick={() => setConfirmReset(true)}><RotateCcw size={14} /> Reset preferences</button>
        )}
      </footer>
      {!storageError && <p className="settings-saved-note"><Check size={12} /> Local preference storage is working. No preference contains an API key.</p>}
    </section>
  );
}
