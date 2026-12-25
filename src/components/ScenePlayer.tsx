import {
  Captions,
  Maximize2,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatBeatNumber, formatTimecode } from "../../shared/format.ts";
import { advancePlaybackTime, clamp, sampleTransform } from "../../shared/motion.ts";
import { stageDimensions } from "../../shared/stage.ts";
import type { Element, Scene } from "../../shared/scene.ts";

interface ScenePlayerProps {
  scene: Scene;
}

const SPEEDS = [0.75, 1, 1.5];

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

function SceneElement({ element, time }: { element: Element; time: number }) {
  const frame = sampleTransform(element.keyframes, time);
  const transform = `translate(${frame.x} ${frame.y}) rotate(${frame.rotation}) scale(${frame.scale})`;
  const opacity = clamp(frame.opacity);

  if (element.type === "group") {
    // A joint: the group transform carries its parts, each part keeps its own keyframes.
    return (
      <g transform={transform} opacity={opacity}>
        {element.children.map((child) => <SceneElement key={child.id} element={child} time={time} />)}
      </g>
    );
  }
  if (element.type === "sprite") {
    return (
      <image
        href={element.src}
        transform={transform}
        opacity={opacity}
        x={-element.width / 2}
        y={-element.height / 2}
        width={element.width}
        height={element.height}
        preserveAspectRatio="xMidYMid meet"
      />
    );
  }
  if (element.type === "text") {
    return (
      <text
        transform={transform}
        opacity={opacity}
        fill={element.fill}
        fontSize={element.fontSize}
        fontWeight={element.fontWeight}
        textAnchor={element.anchor}
        dominantBaseline="central"
        fontFamily="Inter Variable, Inter, SF Pro Display, Segoe UI, Arial, sans-serif"
        letterSpacing={element.fontSize >= 48 ? "-1.8" : "0.2"}
      >
        {element.text}
      </text>
    );
  }
  if (element.type === "rect") {
    return (
      <rect
        transform={transform}
        opacity={opacity}
        x={-element.width / 2}
        y={-element.height / 2}
        width={element.width}
        height={element.height}
        rx={element.radius}
        fill={element.fill}
        stroke={element.stroke}
        strokeWidth={element.strokeWidth}
      />
    );
  }
  if (element.type === "circle") {
    return (
      <circle
        transform={transform}
        opacity={opacity}
        cx={0}
        cy={0}
        r={element.radius}
        fill={element.fill}
        stroke={element.stroke}
        strokeWidth={element.strokeWidth}
      />
    );
  }
  return (
    <path
      transform={transform}
      opacity={opacity}
      d={element.d}
      fill={element.fill}
      stroke={element.stroke}
      strokeWidth={element.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

export function ScenePlayer({ scene }: ScenePlayerProps) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [captions, setCaptions] = useState(true);
  const [loop, setLoop] = useState(false);
  const timeRef = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const gradientId = useId().replace(/:/g, "");
  const stage = stageDimensions(scene.aspectRatio);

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
  const renderedTime = reducedMotion && !playing ? beat.duration : localTime;
  const cameraFrame = beat.camera ? sampleTransform(beat.camera, renderedTime) : null;
  const cameraTransform = cameraFrame
    ? `translate(${stage.width / 2} ${stage.height / 2}) scale(${cameraFrame.scale}) translate(${-cameraFrame.x} ${-cameraFrame.y})`
    : undefined;

  const seek = (value: number) => {
    const next = clamp(value, 0, scene.duration);
    timeRef.current = next;
    setTime(next);
  };

  useEffect(() => {
    timeRef.current = 0;
    setTime(0);
    setPlaying(!reducedMotion);
  }, [scene, reducedMotion]);

  useEffect(() => {
    if (!playing) return;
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
  }, [playing, scene.duration, speed, loop]);

  const restart = () => {
    seek(0);
    setPlaying(!reducedMotion);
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
    if (event.target instanceof HTMLInputElement) return;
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
      const index = SPEEDS.indexOf(speed);
      setSpeed(SPEEDS[clamp(index + direction, 0, SPEEDS.length - 1)]);
    }
  };

  return (
    <div
      className="player-shell"
      ref={shellRef}
      tabIndex={0}
      onKeyDown={handleKeys}
      aria-label="Motion scene player. Press question mark in the app for keyboard shortcuts."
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
            {beat.elements.map((element) => <SceneElement key={element.id} element={element} time={renderedTime} />)}
          </g>
        </svg>
        <div className="scene-overlay-top">
          <span>BEAT {formatBeatNumber(safeBeatIndex)} / {String(scene.beats.length).padStart(2, "0")}</span>
          <span className={playing ? "live-indicator playing" : "live-indicator"}>
            <i />{playing ? "PLAYING" : "PAUSED"}
          </span>
        </div>
        {captions && scene.captions && (
          <div className="scene-caption" aria-live="off">{beat.narration}</div>
        )}
      </div>

      <div className="player-controls">
        <button className="play-button" onClick={() => time >= scene.duration ? restart() : setPlaying((value) => !value)} aria-label={playing ? "Pause scene" : "Play scene"}>
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <button className="icon-button player-icon" onClick={restart} aria-label="Restart scene" title="Restart (Home)">
          <RotateCcw size={15} />
        </button>
        <button
          className={`icon-button player-icon ${loop ? "active" : ""}`}
          onClick={() => setLoop((value) => !value)}
          aria-label={loop ? "Disable loop" : "Enable loop"}
          aria-pressed={loop}
          title="Loop preview (L)"
        >
          <Repeat2 size={16} />
        </button>
        <span className="timecode">{formatTimecode(time)} <i>/</i> {formatTimecode(scene.duration)}</span>
        <input
          className="timeline-range"
          type="range"
          min={0}
          max={scene.duration}
          step={0.01}
          value={time}
          onChange={(event) => seek(Number(event.target.value))}
          style={{ "--range-progress": `${(time / scene.duration) * 100}%` } as React.CSSProperties}
          aria-label="Scene position"
        />
        <button className="speed-button" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} title="Change speed (< or >)">
          {speed}×
        </button>
        <button className={`icon-button player-icon ${captions ? "active" : ""}`} onClick={() => setCaptions((value) => !value)} aria-label={captions ? "Hide captions" : "Show captions"} aria-pressed={captions} title="Captions (C)">
          <Captions size={17} />
        </button>
        <button className="icon-button player-icon" onClick={() => void toggleFullscreen()} aria-label="Toggle fullscreen" title="Fullscreen (F)">
          <Maximize2 size={15} />
        </button>
      </div>

      <div className="beat-tabs" aria-label="Scene beats">
        {scene.beats.map((item, index) => (
          <button
            key={item.id}
            className={index === safeBeatIndex ? "active" : ""}
            style={{ flexGrow: item.duration }}
            onClick={() => { seek(starts[index] + 0.001); setPlaying(!reducedMotion); }}
            aria-current={index === safeBeatIndex ? "step" : undefined}
          >
            <span>{formatBeatNumber(index)}</span>{item.title}
          </button>
        ))}
      </div>
    </div>
  );
}
