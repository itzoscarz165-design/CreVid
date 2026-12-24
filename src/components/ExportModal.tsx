import {
  CheckCircle2,
  CircleAlert,
  Clapperboard,
  Download,
  FileJson,
  Film,
  Info,
  Loader2,
  Mic2,
  ShieldCheck,
  Square,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { QualityReport, Scene } from "../../shared/scene.ts";
import type { NarrationPublicConfig } from "../../shared/narration.ts";
import { exportDimensions } from "../../shared/stage.ts";
import type { ToastMessage } from "../types.ts";
import { requestAndMixNarration } from "../lib/narrationAudio.ts";
import { selectNarrationAudioConfig } from "../lib/audioExport.ts";
import type { NarrationAudioCodec } from "../lib/audioExport.ts";
import {
  downloadBlob,
  formatFileSize,
  getVideoExportSupport,
  isVideoExportCancelled,
  renderSceneVideo,
  supportsVideoSettings,
  VIDEO_FORMATS,
} from "../lib/videoExport.ts";
import type {
  VideoExportResult,
  VideoExportStage,
  VideoFormat,
  VideoFps,
  VideoResolution,
} from "../lib/videoExport.ts";
import { Modal } from "./Modal.tsx";

interface ExportModalProps {
  scene: Scene;
  quality: QualityReport;
  narrationConfig: NarrationPublicConfig;
  onClose: () => void;
  onOpenNarration: () => void;
  onExportJson: () => void;
  notify: (text: string, type?: ToastMessage["type"]) => void;
}

type CompletedExport = VideoExportResult & { url: string };

const STAGE_LABELS: Record<VideoExportStage, string> = {
  preparing: "Preparing encoder…",
  narration: "Synthesizing and aligning narration…",
  audio: "Encoding narration audio…",
  rendering: "Rendering frames…",
  finalizing: "Finalizing video…",
};

export function ExportModal({ scene, quality, narrationConfig, onClose, onOpenNarration, onExportJson, notify }: ExportModalProps) {
  const support = useMemo(() => getVideoExportSupport(), []);
  const [format, setFormat] = useState<VideoFormat>(() => support.formats.mp4 ? "mp4" : "webm");
  const [resolution, setResolution] = useState<VideoResolution>(720);
  const [fps, setFps] = useState<VideoFps>(30);
  const [captions, setCaptions] = useState(true);
  const [narration, setNarration] = useState(false);
  const [audioSupport, setAudioSupport] = useState<"idle" | "checking" | "supported" | "unsupported">("idle");
  const [audioCodec, setAudioCodec] = useState<NarrationAudioCodec | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<VideoExportStage>("preparing");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompletedExport | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dimensions = exportDimensions(resolution, scene.aspectRatio);
  const portrait = scene.aspectRatio === "9:16";
  const formatLabel = format === "mp4" ? "MP4" : "WebM";
  const selectedMimeType = support.formats[format];
  const anyFormatSupported = Boolean(support.formats.mp4 || support.formats.webm);
  const canExport = quality.status === "passed" && Boolean(selectedMimeType)
    && supportsVideoSettings(format, resolution, fps) && !busy
    && (!narration || (narrationConfig.configured && audioSupport === "supported"));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!narration) {
      setAudioSupport("idle");
      setAudioCodec(null);
      return () => { active = false; };
    }
    setAudioSupport("checking");
    setAudioCodec(null);
    void selectNarrationAudioConfig(format).then((config) => {
      if (!active) return;
      setAudioCodec(config?.muxerCodec || null);
      setAudioSupport(config ? "supported" : "unsupported");
    }).catch(() => {
      if (active) setAudioSupport("unsupported");
    });
    return () => { active = false; };
  }, [format, narration]);

  useEffect(() => {
    if (busy) cancelRef.current?.focus();
  }, [busy]);

  function clearPreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setResult(null);
  }

  function changeFormat(nextFormat: VideoFormat) {
    clearPreview();
    setFormat(nextFormat);
    setError(null);
  }

  async function startExport() {
    if (busy || quality.status !== "passed" || !selectedMimeType || !supportsVideoSettings(format, resolution, fps)) return;
    if (narration && (!narrationConfig.configured || audioSupport !== "supported")) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    clearPreview();
    setBusy(true);
    setCancelRequested(false);
    setProgress(narration ? 0.01 : 0);
    setStage(narration ? "narration" : "preparing");
    setError(null);

    try {
      const audioSamples = narration
        ? await requestAndMixNarration(scene, controller.signal)
        : undefined;
      if (controller.signal.aborted) return;
      const exported = await renderSceneVideo(scene, {
        format,
        resolution,
        fps,
        captions,
        audioSamples,
        signal: controller.signal,
        onProgress: (value) => {
          if (mountedRef.current && !controller.signal.aborted) setProgress(value);
        },
        onStage: (value) => {
          if (mountedRef.current && !controller.signal.aborted) setStage(value);
        },
      });
      if (!mountedRef.current || controller.signal.aborted) return;
      const url = URL.createObjectURL(exported.blob);
      previewUrlRef.current = url;
      setResult({ ...exported, url });
      downloadBlob(exported.blob, exported.fileName);
      notify(`${exported.format.toUpperCase()} ${exported.audioCodec ? "narrated" : "silent"} video ready · ${formatFileSize(exported.blob.size)}`, "success");
    } catch (caught) {
      if (!mountedRef.current) return;
      if (isVideoExportCancelled(caught)) {
        notify("Video export cancelled", "info");
      } else {
        const text = caught instanceof Error ? caught.message : "The video could not be rendered";
        setError(text);
        notify(text, "error");
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
        setCancelRequested(false);
      }
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void startExport();
  }

  function cancelExport() {
    if (!busy || cancelRequested) return;
    setCancelRequested(true);
    controllerRef.current?.abort();
  }

  return (
    <Modal
      title="Export your motion"
      eyebrow="LOCAL VIDEO RENDER"
      onClose={() => { if (!busy) onClose(); }}
      closeDisabled={busy}
      className="export-modal"
    >
      <p className="modal-intro">Render the validated scene on this device. Video frames never leave your browser. Silent export makes no AI request; optional narration sends only the approved beat captions to your separately configured TTS provider.</p>

      <div className="export-workspace-scene"><Clapperboard size={15} /><span>Exporting this chat’s workspace</span><strong>{scene.title}</strong></div>

      <div className={`export-quality ${quality.status === "passed" ? "passed" : "failed"}`}>
        {quality.status === "passed" ? <ShieldCheck size={17} /> : <CircleAlert size={17} />}
        <div>
          <strong>{quality.status === "passed" ? `Quality approved · ${quality.score}/100` : "Quality review needed"}</strong>
          <p>{quality.status === "passed" ? "All six gates passed. The approved scene is used for export." : "Run quality control and resolve the failed gates before rendering video."}</p>
        </div>
      </div>

      {!anyFormatSupported && (
        <div className="export-unsupported" role="alert">
          <CircleAlert size={17} />
          <div><strong>Video encoding is unavailable in this browser</strong><p>Use a current browser with WebCodecs video encoding enabled. JSON export still works.</p></div>
        </div>
      )}

      <form className="export-form" onSubmit={submit} data-busy={busy ? "true" : "false"}>
        <fieldset className="export-fieldset" disabled={busy}>
          <legend>Video format</legend>
          <div className="export-format-grid" role="radiogroup" aria-label="Video format">
            {VIDEO_FORMATS.map((item) => {
              const supported = Boolean(support.formats[item.id]);
              return (
                <label key={item.id} className={`export-format-card ${format === item.id ? "selected" : ""} ${!supported ? "unsupported" : ""}`}>
                  <input
                    type="radio"
                    name="video-format"
                    value={item.id}
                    checked={format === item.id}
                    onChange={() => changeFormat(item.id)}
                    disabled={!supported}
                    aria-label={`${item.label} video format`}
                  />
                  <Film size={17} />
                  <span><strong>{item.label}</strong><small>{supported ? item.detail : "Not supported here"}</small></span>
                  {format === item.id && supported && <CheckCircle2 size={14} className="export-format-check" />}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="export-settings">
          <label className="export-field" htmlFor="export-resolution">
            <span>Resolution</span>
            <select id="export-resolution" value={resolution} onChange={(event) => { clearPreview(); setResolution(Number(event.target.value) as VideoResolution); }} disabled={busy}>
              <option value={720}>{`${exportDimensions(720, scene.aspectRatio).width} × ${exportDimensions(720, scene.aspectRatio).height} · ${portrait ? "Vertical HD" : "HD"}`}</option>
              <option value={1080}>{`${exportDimensions(1080, scene.aspectRatio).width} × ${exportDimensions(1080, scene.aspectRatio).height} · ${portrait ? "Vertical Full HD" : "Full HD"}`}</option>
            </select>
          </label>
          <label className="export-field" htmlFor="export-fps">
            <span>Frame rate</span>
            <select id="export-fps" value={fps} onChange={(event) => { clearPreview(); setFps(Number(event.target.value) as VideoFps); }} disabled={busy}>
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
          </label>
        </div>

        <label className="export-caption-toggle">
          <input type="checkbox" checked={captions} onChange={(event) => { clearPreview(); setCaptions(event.target.checked); }} disabled={busy} />
          <span><strong>Include captions in the video</strong><small>Burn in the current beat’s narration as on-screen text.</small></span>
        </label>

        <div className="export-narration-option">
          <label className="export-caption-toggle">
            <input type="checkbox" checked={narration} onChange={(event) => { clearPreview(); setNarration(event.target.checked); setError(null); }} disabled={busy || !narrationConfig.configured} />
            <span><strong>Include AI-generated narration</strong><small>{narrationConfig.configured ? `${narrationConfig.providerName || "Narration provider"} · ${narrationConfig.model || "configured model"} · separate key · provider charges may apply.` : "Optional. Connect a separate text-to-speech key first; silent export remains free of AI requests."}</small></span>
          </label>
          {!narrationConfig.configured && <button type="button" className="text-button export-narration-setup" onClick={onOpenNarration} disabled={busy}><Mic2 size={13} /> Set up narration</button>}
          {narration && audioSupport === "checking" && <p className="export-audio-support" role="status"><Loader2 size={12} className="spin" /> Checking {formatLabel} audio encoder support…</p>}
          {narration && audioSupport === "supported" && <p className="export-audio-support supported"><CheckCircle2 size={12} /> {audioCodec?.toUpperCase()} audio is supported here. Clips are aligned to beat boundaries; overrun beyond 2× stops honestly.</p>}
          {narration && audioSupport === "unsupported" && <p className="export-audio-support error" role="alert"><CircleAlert size={12} /> This browser cannot encode narration in {formatLabel}. Choose silent export or another browser.</p>}
        </div>

        <div className="export-spec" aria-label="Export specifications">
          <span>{scene.duration.toFixed(1)} sec</span><i />
          <span>{dimensions.width} × {dimensions.height}</span><i />
          <span>{fps} fps</span><i />
          <span>{narration ? `AI narration · ${audioCodec?.toUpperCase() || "checking"}` : "Silent video"}</span>
        </div>

        {busy && (
          <div className="export-progress" role="status" aria-live="polite">
            <div className="export-progress-label"><span><Loader2 size={13} className="spin" /> {STAGE_LABELS[stage]}</span><strong>{Math.round(progress * 100)}%</strong></div>
            <div className="export-progress-track" role="progressbar" aria-label="Video export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <span style={{ width: `${Math.max(2, progress * 100)}%` }} />
            </div>
            <p>{stage === "narration" ? "Contacting your narration provider and decoding each beat. Cancel stops the request without changing your scene." : "Keep this tab visible while media encodes locally. You can cancel without affecting your scene."}</p>
          </div>
        )}

        {error && <div className="export-error" role="alert"><CircleAlert size={15} /><span>{error}</span></div>}

        {result && !busy && (
          <div className="export-complete">
            <div className="export-complete-heading"><CheckCircle2 size={17} /><div><strong>Your video is ready</strong><span>{result.fileName} · {formatFileSize(result.blob.size)} · {result.frameCount} frames · {result.audioCodec ? `${result.audioCodec.toUpperCase()} narration` : "silent"}</span></div></div>
            <video className="export-preview" style={{ aspectRatio: scene.aspectRatio.replace(":", " / ") }} src={result.url} controls playsInline preload="metadata" aria-label="Exported video preview" />
            {result.audioCodec && <p className="export-ai-disclosure"><Mic2 size={12} /> This video contains an AI-generated voice, not a human speaker.</p>}
            <a className="secondary-modal-button export-download-link" href={result.url} download={result.fileName}><Download size={14} /> Download again</a>
          </div>
        )}

        <div className="export-actions">
          <button type="button" className="secondary-modal-button" onClick={onExportJson} disabled={busy}><FileJson size={14} /> JSON + report</button>
          {busy ? (
            <button ref={cancelRef} type="button" className="danger-modal-button" onClick={cancelExport} disabled={cancelRequested}>
              <Square size={13} fill="currentColor" /> {cancelRequested ? "Cancelling…" : "Cancel export"}
            </button>
          ) : (
            <button type="submit" className="primary-modal-button" disabled={!canExport} data-autofocus>
              <Download size={14} /> Export {formatLabel}
            </button>
          )}
        </div>
      </form>

      <div className="export-footnote"><Info size={13} /><p>MP4 and WebM both offer 720p/1080p at 30/60 fps where the browser’s codec check passes. Rendering may take longer than the scene. Narration is optional, uses a separate provider key, and is encoded as AAC or Opus according to support; captions remain optional.</p></div>
    </Modal>
  );
}
