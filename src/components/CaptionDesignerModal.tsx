import { CheckCircle2, CircleAlert, RotateCcw, Type } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { captionStyleFor } from "../../shared/captions.ts";
import { reviewScene } from "../../shared/quality.ts";
import { sceneSchema } from "../../shared/scene.ts";
import type { CaptionStyle, Scene } from "../../shared/scene.ts";
import type { ToastMessage } from "../types.ts";
import { CaptionStyleFields } from "./CaptionStyleFields.tsx";
import { Modal } from "./Modal.tsx";
import { ScenePlayer } from "./ScenePlayer.tsx";

interface CaptionDesignerModalProps {
  scene: Scene;
  onClose: () => void;
  onApply: (scene: Scene) => boolean;
  notify: (text: string, type?: ToastMessage["type"]) => void;
}

export function CaptionDesignerModal({ scene, onClose, onApply, notify }: CaptionDesignerModalProps) {
  const [style, setStyle] = useState<CaptionStyle>(() => captionStyleFor(scene));
  const deferredStyle = useDeferredValue(style);
  const draft = useMemo(() => sceneSchema.parse({ ...structuredClone(scene), captionStyle: deferredStyle }), [scene, deferredStyle]);
  const report = useMemo(() => reviewScene(draft), [draft]);
  const failed = report.checks.filter((check) => check.status === "fail");

  function apply() {
    if (report.status !== "passed") return;
    if (onApply(draft)) {
      notify("Caption design applied to the scene and saved project");
      onClose();
    }
  }

  return (
    <Modal title="Caption designer" eyebrow="READABLE ON EVERY FRAME" onClose={onClose} className="director-modal caption-designer-modal">
      <p className="modal-intro">Style the burned-in captions in both the live preview and exported video. Word timing is deterministic, and readability is rechecked before anything is applied.</p>
      <div className="director-workspace">
        <div className="director-preview">
          <ScenePlayer scene={draft} compact initialTime={draft.duration * 0.55} />
          <div className={`director-quality ${report.status}`} role="status">
            {report.status === "passed" ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
            <div><strong>{report.status === "passed" ? "Caption readability passed" : "Readability needs attention"}</strong><p>{report.status === "passed" ? "Size, text contrast, and optional highlight contrast pass." : failed.map((check) => check.detail).join(" · ")}</p></div>
          </div>
        </div>
        <div className="director-controls">
          <CaptionStyleFields value={style} onChange={setStyle} idPrefix="caption-designer" />
          <div className="director-actions">
            <button className="secondary-modal-button" onClick={() => setStyle(captionStyleFor(scene))}><RotateCcw size={14} /> Reset</button>
            <button className="primary-modal-button" onClick={apply} disabled={report.status !== "passed"}><Type size={14} /> Apply captions</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
