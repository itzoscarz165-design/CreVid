import {
  Captions,
  Crosshair,
  Maximize2,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  ScanLine,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatBeatNumber, formatTimecode } from "../../shared/format.ts";
import { brandLogoLayout } from "../../shared/brandLogo.ts";
import {
  activeCaptionWord,
  captionColors,
  captionStyleFor,
  captionWords,
  fontFamilyStack,
} from "../../shared/captions.ts";
import { advancePlaybackTime, clamp, sampleTransform } from "../../shared/motion.ts";
import { safeFrame, stageDimensions } from "../../shared/stage.ts";
import type { AspectRatio } from "../../shared/stage.ts";
import { PLAYBACK_SPEEDS } from "../../shared/settings.ts";
import type { SafeAreaOverlay } from "../../shared/settings.ts";
import type { Element, QualityIssue, Scene } from "../../shared/scene.ts";
import { useSettings } from "../lib/settings.tsx";

export type { SafeAreaOverlay } from "../../shared/settings.ts";
export interface SceneInspection {
  issue: QualityIssue;
  nonce: number;
}

interface ScenePlayerProps {
  scene: Scene;
  inspection?: SceneInspection | null;
  compact?: boolean;
  initialTime?: number;
  suspended?: boolean;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function SceneElement({ element, time, inspectedId }: { element: Element; time: number; inspectedId?: string }) {
  const frame = sampleTransform(element.keyframes, time);
  const transform = `translate(${frame.x} ${frame.y}) rotate(${frame.rotation}) scale(${frame.scale})`;
  const opacity = clamp(frame.opacity);
  const className = inspectedId === element.id ? "scene-element-inspected" : undefined;

  if (element.type === "group") {
    return (
      <g transform={transform} opacity={opacity} className={className}>
        {element.children.map((child) => <SceneElement key={child.id} element={child} time={time} inspectedId={inspectedId} />)}
      </g>
    );
  }
  if (element.type === "sprite") {
    return <image className={className} href={element.src} transform={transform} opacity={opacity} x={-element.width / 2} y={-element.height / 2} width={element.width} height={element.height} preserveAspectRatio="xMidYMid meet" />;
  }
  if (element.type === "text") {
    return (
      <text
        className={className}
        transform={transform}
        opacity={opacity}
        fill={element.fill}
        fontSize={element.fontSize}
        fontWeight={element.fontWeight}
        textAnchor={element.anchor}
        dominantBaseline="central"
        fontFamily={fontFamilyStack(element.fontFamily ?? "sans")}
        letterSpacing={element.fontSize >= 48 ? "-1.8" : "0.2"}
      >
        {element.text}
      </text>
    );
  }
  if (element.type === "rect") {
    return <rect className={className} transform={transform} opacity={opacity} x={-element.width / 2} y={-element.height / 2} width={element.width} height={element.height} rx={element.radius} fill={element.fill} stroke={element.stroke} strokeWidth={element.strokeWidth} />;
  }
  if (element.type === "circle") {
    return <circle className={className} transform={transform} opacity={opacity} cx={0} cy={0} r={element.radius} fill={element.fill} stroke={element.stroke} strokeWidth={element.strokeWidth} />;
  }
  return <path className={className} transform={transform} opacity={opacity} d={element.d} fill={element.fill} stroke={element.stroke} strokeWidth={element.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />;
}

function SafeAreaGuides({ overlay, aspectRatio }: { overlay: SafeAreaOverlay; aspectRatio: AspectRatio }) {
  if (overlay === "none") return null;
  const stage = stageDimensions(aspectRatio);
  const safe = safeFrame(aspectRatio);
  const titleStyle = {
    left: `${(safe.left / stage.width) * 100}%`,
    right: `${((stage.width - safe.right) / stage.width) * 100}%`,
    top: `${(safe.top / stage.height) * 100}%`,
    bottom: `${((stage.height - safe.bottom) / stage.height) * 100}%`,
  } as React.CSSProperties;
  const platform = overlay !== "title" && overlay !== "captions";
  return (
    <div className={`safe-area-guides ${overlay}`} aria-hidden="true">
      {(overlay === "title" || platform) && <div className="title-safe-guide" style={titleStyle}><span>TITLE SAFE</span></div>}
      {(overlay === "captions" || platform) && <div className="caption-safe-guide"><span>CAPTION SAFE</span></div>}
      {platform && (
        <>
          <div className="platform-guide-top"><span>{overlay.toUpperCase()}</span><i /><i /></div>
          <div className="platform-guide-rail"><i /><i /><i /></div>
          <div className="platform-guide-bottom"><strong>@crevid</strong><span>Approximate platform interface · preview only</span><i /></div>
        </>
      )}
    </div>
  );
}

export function ScenePlayer({ scene, inspection = null, compact = false, initialTime, suspended = false }: ScenePlayerProps) {
  const { settings } = useSettings();
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(settings.playbackSpeed);
  const [captions, setCaptions] = useState(settings.captions);
  const [loop, setLoop] = useState(settings.loop);
  const [overlay, setOverlay] = useState<SafeAreaOverlay>(settings.safeAreaOverlay);
  const [dismissedInspection, setDismissedInspection] = useState<number | null>(null);
  const [interacted, setInteracted] = useState(false);
  const timeRef = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);
  const systemReducedMotion = useReducedMotion();
  const reducedMotion = systemReducedMotion || settings.reducedMotion;
  const playbackDefaultsRef = useRef({ autoplay: settings.autoplay, reducedMotion, suspended });
  playbackDefaultsRef.current = { autoplay: settings.autoplay, reducedMotion, suspended };
  const gradientId = useId().replace(/:/g, "");
  const stage = stageDimensions(scene.aspectRatio);
  const logoLayout = brandLogoLayout(scene);

  const starts = useMemo(() => {
    let total = 0;
    return scene.beats.map((beat) => {
      const start = total;
      total += beat.duration;
      return start;
    });
  }, [scene]);

  const foundBeatIndex = scene.beats.findIndex((item, index) => time < starts[index] + item.duration);
  const safeBeatIndex = foundBeatIndex === -1 ? scene.beats.length - 1 : foundBeatIndex;
  const beat = scene.beats[safeBeatIndex];
  const localTime = clamp(time - starts[safeBeatIndex], 0, beat.duration);
  // Reduced motion may use a settled first frame initially, but never override an explicit seek.
  // Compact previews likewise honor their initialTime so variants compare the same moment.
  const renderedTime = reducedMotion && !playing && !interacted && !compact && time === 0 ? beat.duration : localTime;
  const cameraFrame = beat.camera ? sampleTransform(beat.camera, renderedTime) : null;
  const cameraTransform = cameraFrame
    ? `translate(${stage.width / 2} ${stage.height / 2}) scale(${cameraFrame.scale}) translate(${-cameraFrame.x} ${-cameraFrame.y})`
    : undefined;
  const captionStyle = captionStyleFor(scene);
  const captionColorsValue = captionColors(scene);
  const words = captionWords(beat.narration);
  const activeWord = activeCaptionWord(beat.narration, renderedTime, beat.duration, captionStyle.highlight);
  const activeInspection = inspection && dismissedInspection !== inspection.nonce ? inspection : null;

  const seek = (value: number) => {
    const next = clamp(value, 0, scene.duration);
    timeRef.current = next;
    setInteracted(true);
    setTime(next);
  };

  useEffect(() => setSpeed(settings.playbackSpeed), [settings.playbackSpeed]);
  useEffect(() => setCaptions(settings.captions), [settings.captions]);
  useEffect(() => setLoop(settings.loop), [settings.loop]);
  useEffect(() => setOverlay(settings.safeAreaOverlay), [settings.safeAreaOverlay]);

  useEffect(() => {
    const home = compact ? clamp(initialTime ?? scene.duration * 0.45, 0, scene.duration) : 0;
    const defaults = playbackDefaultsRef.current;
    timeRef.current = home;
    setTime(home);
    setInteracted(false);
    // Autoplay is a creation default, not a reason to restart a hidden/current scene.
    setPlaying(!compact && !defaults.suspended && defaults.autoplay && !defaults.reducedMotion);
    setDismissedInspection(null);
  }, [scene, compact, initialTime]);

  useEffect(() => {
    if (reducedMotion) setPlaying(false);
  }, [reducedMotion]);

  useEffect(() => {
    if (suspended) setPlaying(false);
  }, [suspended]);

  useEffect(() => {
    if (!inspection || compact) return;
    const beatIndex = scene.beats.findIndex((item) => item.id === inspection.issue.beatId);
    if (beatIndex < 0) return;
    setPlaying(false);
    setDismissedInspection(null);
    const beatDuration = scene.beats[beatIndex].duration;
    // Stay inside the issue's beat when a review sample lands exactly on its boundary.
    seek(starts[beatIndex] + clamp(inspection.issue.time, 0, Math.max(0, beatDuration - 0.001)));
  }, [inspection, compact, scene, starts]);

  useEffect(() => {
    if (!playing || compact) return;
    let animation = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = Math.min((now - previous) / 1000, 0.1);
      previous = now;
      const advance = advancePlaybackTime(timeRef.current, delta * speed, scene.duration, loop);
      timeRef.current = advance.time;
      setTime(advance.time);
      if (advance.ended) {
        setPlaying(false);
        return;
      }
      animation = requestAnimationFrame(tick);
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [playing, scene.duration, speed, loop, compact]);

  const restart = () => {
    seek(0);
    setPlaying(!reducedMotion && !compact && !suspended);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      // Fullscreen can be unavailable in embedded previews; all other controls remain usable.
    }
  };

  const handleKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (compact || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    const key = event.key.toLowerCase();
    if (event.code === "Space") {
      event.preventDefault();
      if (time >= scene.duration) restart();
      else setPlaying((value) => !value);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      seek(time + (event.shiftKey ? 5 : 1));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      seek(time - (event.shiftKey ? 5 : 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      restart();
    } else if (key === "c") {
      setCaptions((value) => !value);
    } else if (key === "l") {
      setLoop((value) => !value);
    } else if (key === "f") {
      void toggleFullscreen();
    } else if (key === ">" || key === "<") {
      const direction = key === ">" ? 1 : -1;
      const index = PLAYBACK_SPEEDS.indexOf(speed as (typeof PLAYBACK_SPEEDS)[number]);
      setSpeed(PLAYBACK_SPEEDS[clamp(index + direction, 0, PLAYBACK_SPEEDS.length - 1)]);
    }
  };

  return (
    <div
      className={`player-shell ${compact ? "compact" : ""}`}
      ref={shellRef}
      tabIndex={compact ? -1 : 0}
      onKeyDown={handleKeys}
      aria-label={`${scene.title} motion scene player`}
    >
      <div className={`scene-frame ${scene.aspectRatio === "9:16" ? "portrait" : ""}`}>
        <svg viewBox={`0 0 ${stage.width} ${stage.height}`} role="img" aria-label={`${scene.title}: ${beat.title}`}>
          <defs>
            <radialGradient id={gradientId} cx="85%" cy="4%" r="95%">
              <stop offset="0%" stopColor={scene.palette.accent} stopOpacity="0.12" />
              <stop offset="48%" stopColor={scene.palette.background} stopOpacity="0" />
              <stop offset="100%" stopColor={scene.palette.background} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width={stage.width} height={stage.height} fill={scene.palette.background} />
          <rect width={stage.width} height={stage.height} fill={`url(#${gradientId})`} />
          <g transform={cameraTransform}>
            {beat.elements.map((element) => <SceneElement key={element.id} element={element} time={renderedTime} inspectedId={activeInspection?.issue.elementId} />)}
          </g>
        </svg>
        {scene.brandLogo && logoLayout && (
          <img
            className="brand-logo"
            src={scene.brandLogo.src}
            alt="Brand logo"
            draggable={false}
            style={{
              left: `${(logoLayout.x / stage.width) * 100}%`,
              top: `${(logoLayout.y / stage.height) * 100}%`,
              width: `${(logoLayout.width / stage.width) * 100}%`,
              height: `${(logoLayout.height / stage.height) * 100}%`,
            }}
          />
        )}
        {!compact && <div className="scene-overlay-top">
          <span>BEAT {formatBeatNumber(safeBeatIndex)} / {String(scene.beats.length).padStart(2, "0")}</span>
          <span className={playing ? "live-indicator playing" : "live-indicator"}><i />{playing ? "PLAYING" : "PAUSED"}</span>
        </div>}
        <SafeAreaGuides overlay={compact ? "none" : overlay} aspectRatio={scene.aspectRatio} />
        {captions && scene.captions && (
          <div
            className={`scene-caption ${captionStyle.position} ${captionStyle.background ? "" : "no-background"}`}
            style={{
              "--caption-scale": captionStyle.fontScale,
              "--caption-color": captionColorsValue.normal,
              "--caption-highlight": captionColorsValue.highlight,
              fontFamily: fontFamilyStack(captionStyle.fontFamily),
            } as React.CSSProperties}
            aria-live="off"
          >
            {words.map((word, index) => <span key={`${word}-${index}`} className={index === activeWord ? "active" : ""}>{word}{index < words.length - 1 ? " " : ""}</span>)}
          </div>
        )}
        {activeInspection && !compact && (
          <div className="quality-inspection-banner" role="status">
            <Crosshair size={15} />
            <div><strong>Quality issue · {activeInspection.issue.time.toFixed(2)}s</strong><p>{activeInspection.issue.message}</p><small>{activeInspection.issue.suggestion}</small></div>
            <button className="icon-button" onClick={() => setDismissedInspection(activeInspection.nonce)} aria-label="Dismiss quality inspection"><X size={13} /></button>
          </div>
        )}
      </div>

      {!compact && <>
        <div className="player-controls">
          <button className="play-button" onClick={() => time >= scene.duration ? restart() : setPlaying((value) => !value)} aria-label={playing ? "Pause scene" : "Play scene"}>
            {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
          </button>
          <button className="icon-button player-icon" onClick={restart} aria-label="Restart scene" title="Restart (Home)"><RotateCcw size={15} /></button>
          <button className={`icon-button player-icon ${loop ? "active" : ""}`} onClick={() => setLoop((value) => !value)} aria-label={loop ? "Disable loop" : "Enable loop"} aria-pressed={loop} title="Loop preview (L)"><Repeat2 size={16} /></button>
          <span className="timecode">{formatTimecode(time)} <i>/</i> {formatTimecode(scene.duration)}</span>
          <input className="timeline-range" type="range" min={0} max={scene.duration} step={0.01} value={time} onChange={(event) => seek(Number(event.target.value))} style={{ "--range-progress": `${(time / scene.duration) * 100}%` } as React.CSSProperties} aria-label="Scene position" />
          <button className="speed-button" onClick={() => setSpeed(PLAYBACK_SPEEDS[(PLAYBACK_SPEEDS.indexOf(speed as (typeof PLAYBACK_SPEEDS)[number]) + 1) % PLAYBACK_SPEEDS.length])} title="Change speed (< or >)">{speed}×</button>
          <label className="safe-area-control" title="Preview safe areas and approximate platform interfaces">
            <ScanLine size={15} />
            <select value={overlay} onChange={(event) => setOverlay(event.target.value as SafeAreaOverlay)} aria-label="Safe area overlay">
              <option value="none">Guides off</option>
              <option value="title">Title safe</option>
              <option value="captions">Caption safe</option>
              <option value="tiktok">TikTok</option>
              <option value="reels">Reels</option>
              <option value="shorts">Shorts</option>
              <option value="youtube">YouTube</option>
            </select>
          </label>
          <button className={`icon-button player-icon ${captions ? "active" : ""}`} onClick={() => setCaptions((value) => !value)} aria-label={captions ? "Hide captions" : "Show captions"} aria-pressed={captions} title="Captions (C)"><Captions size={17} /></button>
          <button className="icon-button player-icon" onClick={() => void toggleFullscreen()} aria-label="Toggle fullscreen" title="Fullscreen (F)"><Maximize2 size={15} /></button>
        </div>
        <div className="beat-tabs" aria-label="Scene beats">
          {scene.beats.map((item, index) => (
            <button key={item.id} className={index === safeBeatIndex ? "active" : ""} style={{ flexGrow: item.duration }} onClick={() => { seek(starts[index] + 0.001); setPlaying(!reducedMotion); }} aria-current={index === safeBeatIndex ? "step" : undefined}>
              <span>{formatBeatNumber(index)}</span>{item.title}
            </button>
          ))}
        </div>
      </>}
    </div>
  );
}
