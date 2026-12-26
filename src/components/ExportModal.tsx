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
import { convertSceneAspect } from "../../shared/aspect.ts";
import { defaultBitrateMbps, estimateExportMB, PLATFORM_PRESETS, presetById } from "../../shared/exportPresets.ts";
import type { PlatformPresetId } from "../../shared/exportPresets.ts";
import { reviewScene } from "../../shared/quality.ts";
import type { QualityReport, Scene } from "../../shared/scene.ts";
import type { NarrationPublicConfig } from "../../shared/narration.ts";
import { exportDimensions } from "../../shared/stage.ts";
import type { AspectRatio } from "../../shared/stage.ts";
import type { ToastMessage } from "../types.ts";
import { useSettings } from "../lib/settings.tsx";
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

type CompletedExport = VideoExportResult & { url: string; aspectRatio: AspectRatio };
type Conversion = { scene: Scene; quality: QualityReport; error: string | null };

const STAGE_LABELS: Record<VideoExportStage, string> = {
  preparing: "Preparing encoder…",
  narration: "Synthesizing and aligning narration…",
  audio: "Encoding narration audio…",
  rendering: "Rendering frames…",
  finalizing: "Finalizing video…",
};

function conversionFor(scene: Scene, target: AspectRatio, baseQuality: QualityReport): Conversion {
  if (scene.aspectRatio === target) return { scene: structuredClone(scene), quality: baseQuality, error: null };
  try {
    const converted = convertSceneAspect(scene, target);
    return { scene: converted, quality: reviewScene(converted), error: null };
  } catch (error) {
    return { scene: structuredClone(scene), quality: baseQuality, error: error instanceof Error ? error.message : "Aspect conversion failed" };
  }
}

export function ExportModal({ scene, quality, narrationConfig, onClose, onOpenNarration, onExportJson, notify }: ExportModalProps) {
  const { settings: preferences } = useSettings();
  const support = useMemo(() => getVideoExportSupport(), []);
  const [format, setFormat] = useState<VideoFormat>(() => {
    const preferred = preferences.exportFormat;
    if (preferred !== "auto" && support.formats[preferred]) return preferred;
    return support.formats.mp4 ? "mp4" : "webm";
  });
  const [resolution, setResolution] = useState<VideoResolution>(preferences.exportResolution);
  const [fps, setFps] = useState<VideoFps>(preferences.exportFps);
  const configuredBitrate = (nextFormat: VideoFormat, nextResolution: VideoResolution, nextFps: VideoFps) => preferences.exportBitrateMode === "custom"
    ? preferences.exportBitrateMbps
    : defaultBitrateMbps(nextFormat, nextResolution, nextFps);
  const [bitrateMbps, setBitrateMbps] = useState(() => configuredBitrate(format, resolution, fps));
  const [preset, setPreset] = useState<PlatformPresetId>("custom");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(scene.aspectRatio);
  const [batchAspects, setBatchAspects] = useState<AspectRatio[]>(() => preferences.exportBatchBoth ? ["16:9", "9:16"] : [scene.aspectRatio]);
  const [captions, setCaptions] = useState(preferences.exportCaptions);
  const [narration, setNarration] = useState(false);
  const [audioSupport, setAudioSupport] = useState<"idle" | "checking" | "supported" | "unsupported">("idle");
  const [audioCodec, setAudioCodec] = useState<NarrationAudioCodec | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<VideoExportStage>("preparing");
  const [queueLabel, setQueueLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<CompletedExport[]>([]);
  const controllerRef = useRef<AbortController | null>(null);
  const previewUrlsRef = useRef<string[]>([]);
  const mountedRef = useRef(true);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const conversion = useMemo(() => conversionFor(scene, aspectRatio, quality), [scene, aspectRatio, quality]);
  const activeScene = conversion.scene;
  const activeQuality = conversion.quality;
  const aspectConversions = useMemo(() => (["16:9", "9:16"] as AspectRatio[]).map((target) => ({ target, ...conversionFor(scene, target, quality) })), [scene, quality]);
  const batchConversions = useMemo(() => batchAspects.map((target) => aspectConversions.find((item) => item.target === target)!), [aspectConversions, batchAspects]);
  const dimensions = exportDimensions(resolution, aspectRatio);
  const portrait = aspectRatio === "9:16";
  const formatLabel = format === "mp4" ? "MP4" : "WebM";
  const selectedMimeType = support.formats[format];
  const anyFormatSupported = Boolean(support.formats.mp4 || support.formats.webm);
  const bitrate = Math.round(bitrateMbps * 1_000_000);
  const estimatedMB = estimateExportMB(activeScene.duration, bitrateMbps, narration);
  const settingsSupported = Boolean(selectedMimeType) && supportsVideoSettings(format, resolution, fps)
    && bitrateMbps >= 0.5 && bitrateMbps <= 30;
  const narrationReady = !narration || (narrationConfig.configured && audioSupport === "supported");
  const canExport = settingsSupported && narrationReady && !conversion.error
    && activeQuality.status === "passed" && !busy;
  const canBatch = settingsSupported && narrationReady && !busy && batchConversions.length > 1
    && batchConversions.some((item) => !item.error && item.quality.status === "passed");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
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

  function clearResults() {
    previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrlsRef.current = [];
    setResults([]);
  }

  function changeFormat(nextFormat: VideoFormat) {
    clearResults();
    setPreset("custom");
    setFormat(nextFormat);
    setBitrateMbps(configuredBitrate(nextFormat, resolution, fps));
    setError(null);
  }

  function changeResolution(next: VideoResolution) {
    clearResults();
    setPreset("custom");
    setResolution(next);
    setBitrateMbps(configuredBitrate(format, next, fps));
  }

  function changeFps(next: VideoFps) {
    clearResults();
    setPreset("custom");
    setFps(next);
    setBitrateMbps(configuredBitrate(format, resolution, next));
  }

  function applyPreset(id: PlatformPresetId) {
    clearResults();
    setPreset(id);
    setError(null);
    const next = presetById(id);
    if (!next) return;
    const nextFormat = support.formats[next.format] ? next.format : support.formats.webm ? "webm" : "mp4";
    setFormat(nextFormat);
    setResolution(next.resolution);
    setFps(next.fps);
    setBitrateMbps(next.bitrateMbps);
    setAspectRatio(next.aspectRatio);
    setBatchAspects([next.aspectRatio]);
  }

  async function startExport(batch: boolean) {
    const targets = batch ? batchAspects : [aspectRatio];
    if (busy || !settingsSupported || !narrationReady || !targets.length) return;
    const conversions = targets.map((target) => ({ target, ...conversionFor(scene, target, quality) }));
    if (!conversions.some((item) => !item.error && item.quality.status === "passed")) {
      setError("No selected aspect ratio passes quality control. Adjust the scene or choose another ratio.");
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    clearResults();
    setBusy(true);
    setCancelRequested(false);
    setProgress(narration ? 0.01 : 0);
    setStage(narration ? "narration" : "preparing");
    setQueueLabel(batch ? `Preparing ${targets.length} aspect variants` : "Single export");
    setError(null);
    const completed: CompletedExport[] = [];
    let skipped = 0;

    try {
      // All aspect variants share duration and narration text, so one provider request is enough.
      const audioSamples = narration ? await requestAndMixNarration(scene, controller.signal) : undefined;
      if (controller.signal.aborted) return;
      for (let index = 0; index < conversions.length; index += 1) {
        const item = conversions[index];
        if (item.error || item.quality.status !== "passed") {
          skipped += 1;
          continue;
        }
        setQueueLabel(batch ? `Variant ${index + 1} of ${conversions.length} · ${item.target}` : "Single export");
        const exported = await renderSceneVideo(item.scene, {
          format,
          resolution,
          fps,
          bitrate,
          captions,
          audioSamples,
          fileSuffix: batch ? `${item.target.replace(":", "x")}${preset === "custom" ? "" : `-${preset}`}` : undefined,
          signal: controller.signal,
          onProgress: (value) => {
            if (mountedRef.current && !controller.signal.aborted) setProgress((index + value) / conversions.length);
          },
          onStage: (value) => {
            if (mountedRef.current && !controller.signal.aborted) setStage(value);
          },
        });
        if (!mountedRef.current || controller.signal.aborted) return;
        const url = URL.createObjectURL(exported.blob);
        previewUrlsRef.current.push(url);
        completed.push({ ...exported, url, aspectRatio: item.target });
        setResults([...completed]);
        if (!batch) downloadBlob(exported.blob, exported.fileName);
      }
      if (!completed.length) throw new Error("No selected aspect variant could be rendered");
      setProgress(1);
      if (batch) {
        notify(`${completed.length} aspect videos ready · use the individual download links${skipped ? ` · ${skipped} skipped` : ""}`, skipped ? "info" : "success");
      } else {
        const exported = completed[0];
        notify(`${exported.format.toUpperCase()} ${exported.audioCodec ? "narrated" : "silent"} video ready · ${formatFileSize(exported.blob.size)}`);
      }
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
    void startExport(false);
  }

  function cancelExport() {
    if (!busy || cancelRequested) return;
    setCancelRequested(true);
    controllerRef.current?.abort();
  }

  function toggleBatchAspect(target: AspectRatio) {
    clearResults();
    setBatchAspects((current) => current.includes(target) ? current.filter((item) => item !== target) : [...current, target]);
  }

  return (
    <Modal title="Export your motion" eyebrow="LOCAL VIDEO RENDER" onClose={() => { if (!busy) onClose(); }} closeDisabled={busy} className="export-modal">
      <p className="modal-intro">Render validated scenes on this device. Video frames never leave your browser. Silent export makes no AI request; optional narration sends only the approved beat captions to your separately configured TTS provider.</p>

      <div className="export-workspace-scene"><Clapperboard size={15} /><span>Exporting this chat’s workspace</span><strong>{scene.title}</strong></div>
      <div className={`export-quality ${activeQuality.status === "passed" && !conversion.error ? "passed" : "failed"}`}>
        {activeQuality.status === "passed" && !conversion.error ? <ShieldCheck size={17} /> : <CircleAlert size={17} />}
        <div><strong>{activeQuality.status === "passed" && !conversion.error ? `Quality approved · ${activeQuality.score}/100` : "Quality review needed"}</strong><p>{conversion.error || (activeQuality.status === "passed" ? "The selected aspect ratio passed every gate." : activeQuality.checks.filter((check) => check.status === "fail").map((check) => check.detail).join(" · "))}</p></div>
      </div>

      {!anyFormatSupported && <div className="export-unsupported" role="alert"><CircleAlert size={17} /><div><strong>Video encoding is unavailable in this browser</strong><p>Use a current browser with WebCodecs video encoding enabled. JSON export still works.</p></div></div>}

      <form className="export-form" onSubmit={submit} data-busy={busy ? "true" : "false"}>
        <label className="export-field export-preset-field" htmlFor="export-preset"><span>Platform preset</span><select id="export-preset" value={preset} onChange={(event) => applyPreset(event.target.value as PlatformPresetId)} disabled={busy}><option value="custom">Custom settings</option>{PLATFORM_PRESETS.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.aspectRatio} · {item.resolution}p/{item.fps}</option>)}</select></label>

        <fieldset className="export-fieldset" disabled={busy}>
          <legend>Video format</legend>
          <div className="export-format-grid" role="radiogroup" aria-label="Video format">
            {VIDEO_FORMATS.map((item) => {
              const supported = Boolean(support.formats[item.id]);
              return <label key={item.id} className={`export-format-card ${format === item.id ? "selected" : ""} ${!supported ? "unsupported" : ""}`}>
                <input type="radio" name="video-format" value={item.id} checked={format === item.id} onChange={() => changeFormat(item.id)} disabled={!supported} aria-label={`${item.label} video format`} />
                <Film size={17} /><span><strong>{item.label}</strong><small>{supported ? item.detail : "Not supported here"}</small></span>
                {format === item.id && supported && <CheckCircle2 size={14} className="export-format-check" />}
              </label>;
            })}
          </div>
        </fieldset>

        <div className="export-settings export-settings-three">
          <label className="export-field" htmlFor="export-aspect"><span>Aspect ratio</span><select id="export-aspect" value={aspectRatio} onChange={(event) => { clearResults(); setPreset("custom"); setAspectRatio(event.target.value as AspectRatio); }} disabled={busy}><option value="16:9">16:9 · landscape</option><option value="9:16">9:16 · vertical</option></select></label>
          <label className="export-field" htmlFor="export-resolution"><span>Resolution</span><select id="export-resolution" value={resolution} onChange={(event) => changeResolution(Number(event.target.value) as VideoResolution)} disabled={busy}><option value={720}>{`${exportDimensions(720, aspectRatio).width} × ${exportDimensions(720, aspectRatio).height} · ${portrait ? "Vertical HD" : "HD"}`}</option><option value={1080}>{`${exportDimensions(1080, aspectRatio).width} × ${exportDimensions(1080, aspectRatio).height} · ${portrait ? "Vertical Full HD" : "Full HD"}`}</option></select></label>
          <label className="export-field" htmlFor="export-fps"><span>Frame rate</span><select id="export-fps" value={fps} onChange={(event) => changeFps(Number(event.target.value) as VideoFps)} disabled={busy}><option value={30}>30 fps</option><option value={60}>60 fps</option></select></label>
        </div>

        <label className="export-field export-bitrate-field" htmlFor="export-bitrate"><span>Encoder bitrate <output>{bitrateMbps.toFixed(1)} Mbps · ~{estimatedMB.toFixed(1)} MB estimated</output></span><input id="export-bitrate" type="range" min={0.5} max={30} step={0.5} value={bitrateMbps} onChange={(event) => { clearResults(); setPreset("custom"); setBitrateMbps(Number(event.target.value)); }} disabled={busy} /><small>Estimate includes container overhead{ narration ? " and 64 kbps narration" : ""}; actual codec size varies.</small></label>

        <fieldset className="export-batch-fieldset" disabled={busy}>
          <legend>Batch aspect ratios</legend>
          <div>{(["16:9", "9:16"] as AspectRatio[]).map((target) => {
            const item = aspectConversions.find((candidate) => candidate.target === target)!;
            const valid = !item.error && item.quality.status === "passed";
            return <label key={target} className={valid ? "valid" : "invalid"}><input type="checkbox" checked={batchAspects.includes(target)} onChange={() => toggleBatchAspect(target)} /><span><strong>{target}</strong><small>{item?.error || (valid ? "Quality passed · uniform letterbox" : item?.quality.checks.find((check) => check.status === "fail")?.detail || "Quality failed")}</small></span></label>;
          })}</div>
          <p>Full compositions are scaled uniformly and letterboxed—never cropped. Failed variants are skipped. Batch files have individual download links.</p>
          {batchAspects.length > 1 && <button type="button" className="secondary-modal-button" onClick={() => void startExport(true)} disabled={!canBatch}><Download size={14} /> Export {batchAspects.length}-aspect batch</button>}
        </fieldset>

        <label className="export-caption-toggle"><input type="checkbox" checked={captions} onChange={(event) => { clearResults(); setCaptions(event.target.checked); }} disabled={busy} /><span><strong>Include captions in the video</strong><small>Burn in the current caption design, position, and word highlighting.</small></span></label>

        <div className="export-narration-option">
          <label className="export-caption-toggle"><input type="checkbox" checked={narration} onChange={(event) => { clearResults(); setNarration(event.target.checked); setError(null); }} disabled={busy || !narrationConfig.configured} /><span><strong>Include AI-generated narration</strong><small>{narrationConfig.configured ? `${narrationConfig.providerName || "Narration provider"} · ${narrationConfig.model || "configured model"} · separate key · provider charges may apply.` : "Optional. Connect a separate text-to-speech key first; silent export remains free of AI requests."}</small></span></label>
          {!narrationConfig.configured && <button type="button" className="text-button export-narration-setup" onClick={onOpenNarration} disabled={busy}><Mic2 size={13} /> Set up narration</button>}
          {narration && audioSupport === "checking" && <p className="export-audio-support" role="status"><Loader2 size={12} className="spin" /> Checking {formatLabel} audio encoder support…</p>}
          {narration && audioSupport === "supported" && <p className="export-audio-support supported"><CheckCircle2 size={12} /> {audioCodec?.toUpperCase()} audio is supported here. One narration track is reused across equal-duration batch variants.</p>}
          {narration && audioSupport === "unsupported" && <p className="export-audio-support error" role="alert"><CircleAlert size={12} /> This browser cannot encode narration in {formatLabel}. Choose silent export or another browser.</p>}
        </div>

        <div className="export-spec" aria-label="Export specifications"><span>{activeScene.duration.toFixed(1)} sec</span><i /><span>{dimensions.width} × {dimensions.height}</span><i /><span>{fps} fps</span><i /><span>{bitrateMbps.toFixed(1)} Mbps</span><i /><span>{narration ? `AI narration · ${audioCodec?.toUpperCase() || "checking"}` : "Silent video"}</span></div>

        {busy && <div className="export-progress" role="status" aria-live="polite"><div className="export-progress-label"><span><Loader2 size={13} className="spin" /> {queueLabel} · {STAGE_LABELS[stage]}</span><strong>{Math.round(progress * 100)}%</strong></div><div className="export-progress-track" role="progressbar" aria-label="Video export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><span style={{ width: `${Math.max(2, progress * 100)}%` }} /></div><p>Keep this tab visible while media encodes locally. You can cancel the entire queue without affecting your scene.</p></div>}
        {error && <div className="export-error" role="alert"><CircleAlert size={15} /><span>{error}</span></div>}

        {!!results.length && !busy && <div className="export-complete">
          <div className="export-complete-heading"><CheckCircle2 size={17} /><div><strong>{results.length === 1 ? "Your video is ready" : "Your aspect batch is ready"}</strong><span>{results.length} file{results.length === 1 ? "" : "s"} · rendered locally</span></div></div>
          {results.map((result) => <div className="export-result-item" key={result.url}><div className="export-result-meta"><strong>{result.fileName}</strong><span>{result.aspectRatio} · {formatFileSize(result.blob.size)} · {result.frameCount} frames · {result.audioCodec ? `${result.audioCodec.toUpperCase()} narration` : "silent"}</span></div><video className={`export-preview ${result.aspectRatio === "9:16" ? "portrait" : "landscape"}`} style={{ aspectRatio: `${result.width} / ${result.height}` }} src={result.url} controls playsInline preload="metadata" aria-label={`Exported ${result.aspectRatio} video preview`} />{result.audioCodec && <p className="export-ai-disclosure"><Mic2 size={12} /> This video contains an AI-generated voice, not a human speaker.</p>}<a className="secondary-modal-button export-download-link" href={result.url} download={result.fileName}><Download size={14} /> Download {result.aspectRatio}</a></div>)}
        </div>}

        <div className="export-actions"><button type="button" className="secondary-modal-button" onClick={onExportJson} disabled={busy}><FileJson size={14} /> JSON + report</button>{busy ? <button ref={cancelRef} type="button" className="danger-modal-button" onClick={cancelExport} disabled={cancelRequested}><Square size={13} fill="currentColor" /> {cancelRequested ? "Cancelling…" : "Cancel export"}</button> : <button type="submit" className="primary-modal-button" disabled={!canExport} data-autofocus><Download size={14} /> Export {formatLabel}</button>}</div>
      </form>
      <div className="export-footnote"><Info size={13} /><p>MP4 and WebM offer 720p/1080p at 30/60 fps where supported. Bitrate and size estimates are guidance, not guarantees. Aspect batches use quality-checked uniform letterboxing; narration is optional and uses a separate provider key.</p></div>
    </Modal>
  );
}
