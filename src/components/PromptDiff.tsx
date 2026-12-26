import { Check, RotateCcw, WandSparkles } from "lucide-react";

interface PromptDiffProps {
  original: string;
  current: string;
  onAccept: () => void;
  onRevert: () => void;
}

export function PromptDiff({ original, current, onAccept, onRevert }: PromptDiffProps) {
  const originalLines = new Set(original.split("\n"));
  return (
    <section className="prompt-diff" aria-label="Prompt enhancement comparison">
      <div className="prompt-diff-header">
        <span><WandSparkles size={13} /><strong>Enhancement preview</strong><small>Your words stay editable</small></span>
        <div>
          <button type="button" className="text-button" onClick={onRevert}><RotateCcw size={12} /> Revert</button>
          <button type="button" className="prompt-accept-button" onClick={onAccept}><Check size={12} /> Accept</button>
        </div>
      </div>
      <div className="prompt-diff-grid">
        <div><span>ORIGINAL</span><pre>{original}</pre></div>
        <div><span>ENHANCED · ADDITIONS HIGHLIGHTED</span><pre>{current.split("\n").map((line, index) => <span key={index} className={originalLines.has(line) ? "" : "added"}>{line}{"\n"}</span>)}</pre></div>
      </div>
    </section>
  );
}
