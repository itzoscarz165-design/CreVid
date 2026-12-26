import { Check, CheckCircle2, CircleAlert, GitCompareArrows } from "lucide-react";
import { useMemo } from "react";
import { createCreativeVariants } from "../../shared/variants.ts";
import type { Scene } from "../../shared/scene.ts";
import type { ToastMessage } from "../types.ts";
import { useSettings } from "../lib/settings.tsx";
import { Modal } from "./Modal.tsx";
import { ScenePlayer } from "./ScenePlayer.tsx";

interface VariantsModalProps {
  scene: Scene;
  onClose: () => void;
  onApply: (scene: Scene) => boolean;
  notify: (text: string, type?: ToastMessage["type"]) => void;
}

export function VariantsModal({ scene, onClose, onApply, notify }: VariantsModalProps) {
  const { settings } = useSettings();
  const variants = useMemo(() => createCreativeVariants(scene), [scene]);

  function keep(variantScene: Scene, name: string) {
    if (onApply(variantScene)) {
      notify(`“${name}” is now the current scene · saved and quality checked`);
      onClose();
    }
  }

  return (
    <Modal title="Compare creative variants" eyebrow="DETERMINISTIC A/B/C · NO API REQUEST" onClose={onClose} className="director-modal variants-modal">
      <p className="modal-intro">Compare the current scene with two local interpretations. Bold uses faster ease-out movement and Calm uses softer easing; motion spots also receive warm/cool palettes, while paper artwork keeps its original palette. Only passing variants can replace your scene.</p>
      <div className="variant-grid">
        {variants.map((variant) => (
          <article className="variant-card" key={variant.id} data-variant={variant.id}>
            <div className="variant-card-heading"><div><span>{variant.id === "original" ? "A" : variant.id === "bold" ? "B" : "C"}</span><h3>{variant.name}</h3></div><span className={`variant-quality ${variant.quality.status}`}>{variant.quality.status === "passed" ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}{variant.quality.score}/100</span></div>
            <p>{variant.description}</p>
            <ScenePlayer scene={variant.scene} compact initialTime={variant.scene.duration * settings.variantPreview} />
            {variant.quality.status === "failed" && <div className="variant-issues">{variant.quality.checks.filter((check) => check.status === "fail").map((check) => <span key={check.id}>{check.detail}</span>)}</div>}
            <button className={variant.quality.status === "passed" ? "primary-modal-button" : "secondary-modal-button"} disabled={variant.quality.status !== "passed"} onClick={() => keep(variant.scene, variant.name)}><GitCompareArrows size={14} /> {variant.id === "original" ? "Keep current" : "Keep this variant"}</button>
          </article>
        ))}
      </div>
      <p className="variant-footnote"><Check size={12} /> Variants are generated locally from the current scene. No provider key, network request, or generative charge is involved.</p>
    </Modal>
  );
}
