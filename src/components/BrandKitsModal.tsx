import { Check, CheckCircle2, CircleAlert, Palette, Plus, Save, Trash2 } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { applyBrandKit, brandKitSchema, createBrandKit, hasWordmarkSlot } from "../../shared/brand.ts";
import type { BrandKit, MotionPersonality } from "../../shared/brand.ts";
import { reviewScene } from "../../shared/quality.ts";
import type { FontFamily, Scene } from "../../shared/scene.ts";
import { readBrandKits, upsertBrandKit, writeBrandKits } from "../lib/brandKits.ts";
import { fileToBrandLogo } from "../lib/brandLogo.ts";
import { useSettings } from "../lib/settings.tsx";
import type { ToastMessage } from "../types.ts";
import { CaptionStyleFields } from "./CaptionStyleFields.tsx";
import { Modal } from "./Modal.tsx";
import { ScenePlayer } from "./ScenePlayer.tsx";

interface BrandKitsModalProps {
  scene: Scene;
  onClose: () => void;
  onApply: (scene: Scene) => boolean;
  notify: (text: string, type?: ToastMessage["type"]) => void;
}

const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function BrandKitsModal({ scene, onClose, onApply, notify }: BrandKitsModalProps) {
  const { settings } = useSettings();
  const initialKits = useMemo(() => readBrandKits(), []);
  const [kits, setKits] = useState<BrandKit[]>(initialKits);
  const [selectedId, setSelectedId] = useState<string | null>(initialKits[0]?.id ?? null);
  const [draft, setDraft] = useState<BrandKit>(() => initialKits[0] ? structuredClone(initialKits[0]) : createBrandKit(scene, "My brand kit", uid()));
  const [logoReading, setLogoReading] = useState(false);
  const deferredDraft = useDeferredValue(draft);
  const preview = useMemo(() => {
    try {
      return applyBrandKit(scene, deferredDraft);
    } catch {
      return scene;
    }
  }, [scene, deferredDraft]);
  const previewReport = useMemo(() => reviewScene(preview), [preview]);
  const wordmarkSlot = hasWordmarkSlot(scene);

  function newKit() {
    setSelectedId(null);
    setDraft(createBrandKit(scene, "My brand kit", uid()));
  }

  function selectKit(id: string) {
    const kit = kits.find((item) => item.id === id);
    if (!kit) return;
    setSelectedId(id);
    setDraft(structuredClone(kit));
  }

  function update(patch: Partial<BrandKit>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function chooseLogo(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setLogoReading(true);
    try {
      const logo = await fileToBrandLogo(file);
      update({ logoSrc: logo.src, logoAspectRatio: logo.aspectRatio, showLogo: settings.brandLogoAutoEnable });
      notify(settings.brandLogoAutoEnable ? "Logo resized locally and added to this brand kit" : "Logo resized locally · enable the watermark when you are ready");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The logo could not be processed", "error");
    } finally {
      setLogoReading(false);
    }
  }

  function save() {
    const candidate = { ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() };
    const parsed = brandKitSchema.safeParse(candidate);
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message || "Check the brand kit fields", "error");
      return;
    }
    const next = upsertBrandKit(kits, parsed.data);
    const saved = writeBrandKits(next);
    setKits(next);
    setDraft(parsed.data);
    setSelectedId(parsed.data.id);
    notify(saved ? `Brand kit “${parsed.data.name}” saved in this browser` : "Kit is available this session, but browser storage could not save it", saved ? "success" : "error");
  }

  function remove() {
    if (!selectedId) {
      newKit();
      return;
    }
    const next = kits.filter((kit) => kit.id !== selectedId);
    const saved = writeBrandKits(next);
    setKits(next);
    setSelectedId(null);
    setDraft(createBrandKit(scene, "My brand kit", uid()));
    notify(saved ? "Brand kit deleted" : "Kit removed this session, but browser storage could not save the deletion", saved ? "info" : "error");
  }

  function apply() {
    try {
      const next = applyBrandKit(scene, draft);
      const report = reviewScene(next);
      if (report.status !== "passed") {
        notify(report.checks.find((check) => check.status === "fail")?.detail || "This brand combination needs attention", "error");
        return;
      }
      if (onApply(next)) {
        notify(draft.showWordmark && !wordmarkSlot ? "Brand applied · this scene has no compatible wordmark slot" : `Brand kit “${draft.name}” applied and saved`, draft.showWordmark && !wordmarkSlot ? "info" : "success");
        onClose();
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "The brand kit could not be applied", "error");
    }
  }

  return (
    <Modal title="Reusable brand kits" eyebrow="LOCAL STYLE SYSTEM" onClose={onClose} className="director-modal brand-kits-modal">
      <p className="modal-intro">Save palette, typography, caption design, motion personality, a vector wordmark, and a local image logo. Kits stay in this browser; every application is quality-checked.</p>
      <div className="brand-kit-layout">
        <aside className="brand-kit-list" aria-label="Saved brand kits">
          <button className="secondary-modal-button" onClick={newKit}><Plus size={14} /> New from current scene</button>
          <div>
            {kits.length === 0 ? <p className="brand-kit-empty">No saved kits yet. Style the editor, then choose Save kit.</p> : kits.map((kit) => (
              <button key={kit.id} className={selectedId === kit.id ? "selected" : ""} onClick={() => selectKit(kit.id)}>
                <span className="brand-kit-swatches">{Object.values(kit.palette).map((color) => <i key={color} style={{ background: color }} />)}</span>
                <span><strong>{kit.name}</strong><small>{kit.fontFamily} · {kit.motion}</small></span>
                {selectedId === kit.id && <Check size={13} />}
              </button>
            ))}
          </div>
        </aside>

        <div className="brand-kit-editor">
          <div className="brand-kit-editor-grid">
            <label className="director-field" htmlFor="brand-kit-name"><span>Kit name</span><input id="brand-kit-name" value={draft.name} maxLength={48} onChange={(event) => update({ name: event.target.value })} /></label>
            <label className="director-field" htmlFor="brand-kit-font"><span>Scene typography</span><select id="brand-kit-font" value={draft.fontFamily} onChange={(event) => update({ fontFamily: event.target.value as FontFamily })}><option value="sans">Inter · sans</option><option value="serif">Georgia · serif</option><option value="mono">Mono · technical</option></select></label>
          </div>
          <fieldset className="brand-palette-fields"><legend>Palette roles</legend>{(["background", "foreground", "accent", "muted"] as const).map((role) => (
            <label key={role}><span>{role}</span><input type="color" value={draft.palette[role]} onChange={(event) => update({ palette: { ...draft.palette, [role]: event.target.value } })} aria-label={`${role} color`} /><code>{draft.palette[role]}</code></label>
          ))}</fieldset>
          <div className="brand-kit-editor-grid">
            <label className="director-field director-range-field" htmlFor="brand-type-scale"><span>Typography scale <output>{Math.round(draft.typographyScale * 100)}%</output></span><input id="brand-type-scale" type="range" min={0.9} max={1.15} step={0.05} value={draft.typographyScale} onChange={(event) => update({ typographyScale: Number(event.target.value) })} /></label>
            <label className="director-field" htmlFor="brand-motion"><span>Motion personality</span><select id="brand-motion" value={draft.motion} onChange={(event) => update({ motion: event.target.value as MotionPersonality })}><option value="balanced">Balanced · original</option><option value="bold">Bold · faster ease-out</option><option value="calm">Calm · softer ease-in-out</option></select></label>
          </div>
          <div className="brand-wordmark-fields">
            <label className="director-field" htmlFor="brand-wordmark"><span>Vector wordmark</span><input id="brand-wordmark" value={draft.wordmark} maxLength={48} onChange={(event) => update({ wordmark: event.target.value })} placeholder="Your studio name" /></label>
            <label className="director-check-field"><input type="checkbox" checked={draft.showWordmark} onChange={(event) => update({ showWordmark: event.target.checked })} /><span><strong>Use closing brand slot</strong><small>{wordmarkSlot ? "Updates an existing kicker/wordmark element; no new asset is added." : "This scene has no compatible slot; other brand settings still apply."}</small></span></label>
          </div>
          <div className="brand-logo-fields">
            <label className="director-field" htmlFor="brand-logo-upload"><span>Logo image <small>PNG, JPEG, or WebP · resized locally</small></span><input id="brand-logo-upload" type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={(event) => void chooseLogo(event)} disabled={logoReading} /></label>
            {draft.logoSrc && <div className="brand-logo-current"><img id="brand-logo-preview" src={draft.logoSrc} alt="Logo preview" /><span><strong>Embedded logo ready</strong><small>Stored with this kit and scene; no remote asset request.</small></span><button type="button" className="text-button" onClick={() => update({ logoSrc: "", logoAspectRatio: 1, showLogo: false })}>Remove image</button></div>}
            <label className="director-check-field"><input type="checkbox" checked={draft.showLogo} disabled={!draft.logoSrc || logoReading} onChange={(event) => update({ showLogo: event.target.checked })} /><span><strong>Use safe-area logo watermark</strong><small>Appears opposite the captions in the player and exported video.</small></span></label>
            {logoReading && <p className="brand-logo-reading" role="status">Resizing and validating the logo on this device…</p>}
          </div>
          <details className="brand-caption-details"><summary>Caption style included in this kit</summary><CaptionStyleFields value={draft.captionStyle} compact idPrefix="brand-caption" onChange={(captionStyle) => update({ captionStyle })} /></details>
        </div>

        <div className="director-preview brand-kit-preview">
          <ScenePlayer scene={preview} compact initialTime={preview.duration * 0.55} />
          <div className={`director-quality ${previewReport.status}`} role="status">
            {previewReport.status === "passed" ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
            <div><strong>{previewReport.status === "passed" ? "Brand combination passed" : "Brand combination needs attention"}</strong><p>{previewReport.status === "passed" ? "Palette, type, captions, and motion remain valid." : previewReport.checks.filter((check) => check.status === "fail").map((check) => check.detail).join(" · ")}</p></div>
          </div>
        </div>
      </div>
      <div className="director-actions brand-kit-actions">
        <button className="secondary-modal-button danger-text" onClick={remove}><Trash2 size={14} /> {selectedId ? "Delete kit" : "Clear editor"}</button>
        <span />
        <button className="secondary-modal-button" onClick={save} disabled={logoReading}><Save size={14} /> Save kit</button>
        <button className="primary-modal-button" onClick={apply} disabled={previewReport.status !== "passed" || logoReading}><Palette size={14} /> Apply to scene</button>
      </div>
    </Modal>
  );
}
