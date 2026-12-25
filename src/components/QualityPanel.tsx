import { Check, ChevronRight, Crosshair, ExternalLink, RefreshCw, ShieldCheck, X } from "lucide-react";
import type { QualityIssue, QualityReport } from "../../shared/scene.ts";

interface QualityPanelProps {
  report: QualityReport;
  checking: boolean;
  onRerun: () => void;
  onShowStandards: () => void;
  onInspect: (issue: QualityIssue) => void;
}

export function QualityPanel({ report, checking, onRerun, onShowStandards, onInspect }: QualityPanelProps) {
  const passed = report.checks.filter((check) => check.status === "pass").length;
  return (
    <section className={`quality-card ${report.status === "failed" ? "quality-failed" : ""}`} aria-labelledby="quality-title">
      <div className="quality-header">
        <div className="quality-title-group">
          <span className="quality-shield"><ShieldCheck size={19} /></span>
          <div><h2 id="quality-title">Quality control</h2><p>{passed} of {report.checks.length} gates passed</p></div>
        </div>
        <div className={`score-pill ${report.status}`} aria-label={`Quality score ${report.score} out of 100`}><strong>{report.score}</strong><span>/ 100</span></div>
      </div>
      <div className="quality-progress" aria-hidden="true"><span style={{ width: `${report.score}%` }} /></div>
      <div className="quality-grid">
        {report.checks.map((check) => (
          <div className={`quality-check ${check.status}`} key={check.id}>
            <span className="check-icon">{check.status === "pass" ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}</span>
            <div><strong>{check.label}</strong><p>{check.detail}</p></div>
            {!!check.issues?.length && (
              <div className="quality-issue-list">
                {check.issues.map((issue) => (
                  <button key={issue.id} onClick={() => onInspect(issue)} aria-label={`Inspect ${issue.message}`} title={issue.suggestion}>
                    <Crosshair size={11} /><span>{issue.message}</span><small>Inspect</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="quality-attribution">CreVid’s updated rules refine ideas inspired by <a href="https://github.com/DozenTwelve/Papermorph" target="_blank" rel="noreferrer noopener">Papermorph on GitHub <ExternalLink size={10} /></a>.</p>
      <div className="quality-footer">
        <button className="text-button" onClick={onShowStandards}>Review standards <ChevronRight size={14} /></button>
        <button className="text-button" onClick={onRerun} disabled={checking}><RefreshCw size={13} className={checking ? "spin" : ""} />{checking ? "Checking…" : "Re-run checks"}</button>
      </div>
    </section>
  );
}
