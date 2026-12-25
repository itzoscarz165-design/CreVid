import { clamp, sampleTransform } from "../../shared/motion.ts";
import { brandLogoLayout } from "../../shared/brandLogo.ts";
import { activeCaptionWord, captionColors, captionFontSize, captionStyleFor, captionWords, fontFamilyStack } from "../../shared/captions.ts";
import { reviewScene } from "../../shared/quality.ts";
import { sceneSchema } from "../../shared/scene.ts";
import type { Element, Scene } from "../../shared/scene.ts";
import { encodeNarrationTrack, selectNarrationAudioConfig } from "./audioExport.ts";
import type { AudioChunkSink, NarrationAudioCodec, NarrationAudioEncoderConfig } from "./audioExport.ts";
import { NARRATION_SAMPLE_RATE } from "./narrationAudio.ts";
import { exportDimensions, stageDimensions } from "../../shared/stage.ts";
import type { AspectRatio } from "../../shared/stage.ts";
import { defaultBitrateMbps } from "../../shared/exportPresets.ts";

export const VIDEO_FORMATS = [
  { id: "mp4", label: "MP4", detail: "H.264 · 720p/1080p · 30/60 fps" },
  { id: "webm", label: "WebM", detail: "VP8/VP9 · 720p/1080p · 30/60 fps" },
] as const;

export type VideoFormat = (typeof VIDEO_FORMATS)[number]["id"];
export type VideoResolution = 720 | 1080;
export type VideoFps = 30 | 60;

export type VideoExportStage = "preparing" | "narration" | "audio" | "rendering" | "finalizing";

export interface VideoExportOptions {
  format: VideoFormat;
  resolution: VideoResolution;
  fps: VideoFps;
  captions: boolean;
  /** Encoder bitrate in bits per second; the preset default is used when omitted. */
  bitrate?: number;
  /** Optional suffix for batch variants, included in the downloaded file name. */
  fileSuffix?: string;
  audioSamples?: Float32Array;
  /** Preloaded local sprites and the optional embedded brand logo. */
  spriteImages?: Map<string, HTMLImageElement>;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
  onStage?: (stage: VideoExportStage) => void;
}

export interface VideoExportResult {
  blob: Blob;
  fileName: string;
  format: VideoFormat;
  mimeType: string;
  width: number;
  height: number;
  fps: VideoFps;
  duration: number;
  frameCount: number;
  audioCodec: NarrationAudioCodec | null;
}

export interface VideoExportSupport {
  webCodecs: boolean;
  formats: Record<VideoFormat, string | null>;
}

export interface SceneSample {
  beat: Scene["beats"][number];
  beatIndex: number;
  localTime: number;
}

function mp4CodecCandidates(resolution: VideoResolution, fps: VideoFps): string[] {
  if (resolution === 1080) {
    return fps === 60
      ? ["avc1.64002a", "avc1.4d002a", "avc1.42002a", "avc1.640033"]
      : ["avc1.640028", "avc1.4d0028", "avc1.420028", "avc1.64002a"];
  }
  return fps === 60
    ? ["avc1.640028", "avc1.4d0028", "avc1.420028", "avc1.64002a"]
    : ["avc1.64001f", "avc1.4d401f", "avc1.42001f", "avc1.640028"];
}

type EncoderSupportCheck = (config: VideoEncoderConfig) => Promise<boolean>;

async function checkEncoderConfig(config: VideoEncoderConfig, check?: EncoderSupportCheck): Promise<boolean> {
  if (check) return check(config);
  if (typeof VideoEncoder === "undefined") return false;
  const result = await VideoEncoder.isConfigSupported(config);
  return Boolean(result.supported);
}

export async function selectMp4EncoderConfig(
  resolution: VideoResolution,
  fps: VideoFps,
  isConfigSupported?: EncoderSupportCheck,
  aspectRatio: AspectRatio = "16:9",
  bitrate?: number,
): Promise<VideoEncoderConfig | null> {
  const supports = (config: VideoEncoderConfig) => checkEncoderConfig(config, isConfigSupported);
  const { width, height } = exportDimensions(resolution, aspectRatio);
  for (const codec of mp4CodecCandidates(resolution, fps)) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      framerate: fps,
      bitrate: bitrate ?? Math.round(defaultBitrateMbps("mp4", resolution, fps) * 1_000_000),
      latencyMode: "quality",
      avc: { format: "avc" },
    };
    try {
      if (await supports(config)) return config;
    } catch {
      // Try the next H.264 profile/level supported by this browser.
    }
  }
  return null;
}

export async function selectWebmEncoderConfig(
  resolution: VideoResolution,
  fps: VideoFps,
  isConfigSupported?: EncoderSupportCheck,
  aspectRatio: AspectRatio = "16:9",
  bitrate?: number,
): Promise<VideoEncoderConfig | null> {
  const { width, height } = exportDimensions(resolution, aspectRatio);
  for (const codec of ["vp8", "vp09.00.10.08", "vp09.00.31.08"]) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      framerate: fps,
      bitrate: bitrate ?? Math.round(defaultBitrateMbps("webm", resolution, fps) * 1_000_000),
      latencyMode: "quality",
    };
    try {
      if (await checkEncoderConfig(config, isConfigSupported)) return config;
    } catch {
      // Try the next WebM codec supported by this browser.
    }
  }
  return null;
}

export function getVideoExportSupport(): VideoExportSupport {
  // Codec-level support is checked asynchronously before rendering.
  const webCodecs = typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";
  return {
    webCodecs,
    formats: {
      mp4: webCodecs ? "video/mp4" : null,
      webm: webCodecs ? "video/webm" : null,
    },
  };
}

/** Both containers offer the same timeline settings; actual codec support is checked asynchronously. */
export function supportsVideoSettings(format: VideoFormat, resolution: VideoResolution, fps: VideoFps): boolean {
  return (format === "mp4" || format === "webm")
    && (resolution === 720 || resolution === 1080)
    && (fps === 30 || fps === 60);
}

export function videoFrameCount(scene: Scene, fps: VideoFps): number {
  // A final short frame preserves scenes whose duration is not aligned to the frame grid.
  return Math.max(1, Math.ceil(scene.duration * fps - 1e-7));
}

/** Cumulative rounding avoids drift; the last frame ends at the exact scene duration. */
export function videoFrameTiming(frameIndex: number, fps: VideoFps, durationSeconds: number): { timestamp: number; duration: number } {
  const timestamp = Math.round((frameIndex * 1_000_000) / fps);
  const end = Math.min(Math.round(((frameIndex + 1) * 1_000_000) / fps), Math.round(durationSeconds * 1_000_000));
  if (timestamp < 0 || end <= timestamp) throw new Error("Invalid video frame timing");
  return { timestamp, duration: end - timestamp };
}

function findBytes(bytes: Uint8Array, marker: number[], start: number, end: number): number {
  outer: for (let index = start; index <= end - marker.length; index += 1) {
    for (let offset = 0; offset < marker.length; offset += 1) {
      if (bytes[index + offset] !== marker[offset]) continue outer;
    }
    return index;
  }
  return -1;
}

/** webm-muxer stores the last video timestamp; include the final frame's display interval as well. */
export function patchWebmDuration(buffer: ArrayBuffer, durationSeconds: number): void {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error("Invalid WebM duration");
  const bytes = new Uint8Array(buffer);
  const cluster = findBytes(bytes, [0x1f, 0x43, 0xb6, 0x75], 0, bytes.length);
  const headerEnd = cluster < 0 ? bytes.length : cluster;
  const marker = [0x44, 0x89, 0x88]; // EBML Duration ID and an eight-byte float size.
  const offset = findBytes(bytes, marker, 0, headerEnd);
  if (offset < 0 || findBytes(bytes, marker, offset + 1, headerEnd) >= 0 || offset + 11 > headerEnd) {
    throw new Error("CreVid could not verify the WebM duration header");
  }
  new DataView(buffer).setFloat64(offset + marker.length, durationSeconds * 1000, false);
}

/** Landscape dimensions, kept for callers that only support the original 16:9 export. */
export function resolutionDimensions(resolution: VideoResolution): { width: number; height: number } {
  return exportDimensions(resolution, "16:9");
}

export function createVideoFileName(title: string, format: VideoFormat): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `${slug || "crevid-scene"}.${format}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Use the same beat-boundary rules as the interactive player. */
export function sampleScene(scene: Scene, time: number): SceneSample {
  const safeTime = clamp(time, 0, scene.duration);
  let start = 0;
  for (let index = 0; index < scene.beats.length; index += 1) {
    const beat = scene.beats[index];
    const end = start + beat.duration;
    if (safeTime < end || index === scene.beats.length - 1) {
      return {
        beat,
        beatIndex: index,
        localTime: clamp(safeTime - start, 0, beat.duration),
      };
    }
    start = end;
  }
  throw new Error("The scene does not contain a beat to render");
}

export function assertVideoExportScene(scene: Scene): Scene {
  const parsed = sceneSchema.safeParse(scene);
  if (!parsed.success) throw new Error("Video export requires a valid scene format");
  if (reviewScene(parsed.data).status !== "passed") {
    throw new Error("Video export requires all six animation quality gates to pass");
  }
  return parsed.data;
}

function colorWithAlpha(hex: string, alpha: number): string {
  const value = hex.slice(1);
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function roundedRectPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  context.beginPath();
  const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (safeRadius > 0 && typeof context.roundRect === "function") {
    context.roundRect(x, y, width, height, safeRadius);
  } else {
    context.rect(x, y, width, height);
  }
}

function drawElement(
  context: CanvasRenderingContext2D,
  element: Element,
  time: number,
  images?: Map<string, HTMLImageElement>,
  inheritedAlpha = 1,
): void {
  const frame = sampleTransform(element.keyframes, time);
  const opacity = clamp(frame.opacity);
  if (opacity <= 0) return;

  context.save();
  context.globalAlpha = inheritedAlpha * opacity;
  context.translate(frame.x, frame.y);
  context.rotate((frame.rotation * Math.PI) / 180);
  context.scale(frame.scale, frame.scale);

  if (element.type === "group") {
    for (const child of element.children) {
      drawElement(context, child, time, images, inheritedAlpha * opacity);
    }
  } else if (element.type === "sprite") {
    const image = images?.get(element.src);
    if (!image) throw new Error(`The sprite ${element.src} is not available for export`);
    context.drawImage(image, -element.width / 2, -element.height / 2, element.width, element.height);
  } else if (element.type === "text") {
    context.fillStyle = element.fill;
    context.font = `${element.fontWeight} ${element.fontSize}px ${fontFamilyStack(element.fontFamily ?? "sans")}`;
    context.textAlign = element.anchor === "middle" ? "center" : element.anchor === "start" ? "left" : "right";
    context.textBaseline = "middle";
    // Canvas letterSpacing is available in current Chromium; the cast keeps older DOM libs happy.
    (context as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${element.fontSize >= 48 ? -1.8 : 0.2}px`;
    context.fillText(element.text, 0, 0);
  } else if (element.type === "rect") {
    roundedRectPath(
      context,
      -element.width / 2,
      -element.height / 2,
      element.width,
      element.height,
      element.radius,
    );
    context.fillStyle = element.fill;
    context.fill();
    if (element.stroke) {
      context.strokeStyle = element.stroke;
      context.lineWidth = element.strokeWidth ?? 1;
      context.stroke();
    }
  } else if (element.type === "circle") {
    context.beginPath();
    context.arc(0, 0, element.radius, 0, Math.PI * 2);
    context.fillStyle = element.fill;
    context.fill();
    if (element.stroke) {
      context.strokeStyle = element.stroke;
      context.lineWidth = element.strokeWidth ?? 1;
      context.stroke();
    }
  } else {
    const path = new Path2D(element.d);
    if (element.fill !== "none") {
      context.fillStyle = element.fill;
      context.fill(path);
    }
    context.strokeStyle = element.stroke;
    context.lineWidth = element.strokeWidth;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.stroke(path);
  }
  context.restore();
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  const pushLine = () => {
    if (line) lines.push(line);
    line = "";
  };

  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if (context.measureText(word).width > maxWidth) {
      pushLine();
      let chunk = "";
      for (const character of word) {
        if (chunk && context.measureText(chunk + character).width > maxWidth) {
          lines.push(chunk);
          chunk = character;
        } else {
          chunk += character;
        }
      }
      line = chunk;
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      pushLine();
      line = word;
    } else {
      line = candidate;
    }
  }
  pushLine();
  return lines;
}

function drawCaptions(
  context: CanvasRenderingContext2D,
  scene: Scene,
  beat: Scene["beats"][number],
  localTime: number,
  stage: { width: number; height: number },
): void {
  const style = captionStyleFor(scene);
  const colors = captionColors(scene);
  const fontSize = captionFontSize(scene);
  const lineHeight = Math.round(fontSize * 1.4);
  const horizontalPadding = Math.round(fontSize * 0.82);
  const verticalPadding = Math.round(fontSize * 0.5);
  const maxTextWidth = stage.width * 0.775;
  context.save();
  context.font = `500 ${fontSize}px ${fontFamilyStack(style.fontFamily)}`;
  const lines = wrapText(context, beat.narration, maxTextWidth);
  if (!lines.length) {
    context.restore();
    return;
  }
  const textWidth = Math.max(...lines.map((line) => context.measureText(line).width));
  const boxWidth = Math.min(stage.width * 0.825, Math.max(stage.width * 0.2, textWidth + horizontalPadding * 2));
  const boxHeight = lines.length * lineHeight + verticalPadding * 2;
  const x = (stage.width - boxWidth) / 2;
  const y = style.position === "top"
    ? Math.max(stage.height * 0.022, stage.height * 0.031)
    : Math.max(stage.height * 0.022, stage.height - stage.height * 0.031 - boxHeight);
  if (style.background) {
    roundedRectPath(context, x, y, boxWidth, boxHeight, 10);
    context.fillStyle = "rgba(6, 6, 8, 0.86)";
    context.fill();
    context.strokeStyle = "rgba(255, 255, 255, 0.12)";
    context.lineWidth = 1;
    context.stroke();
  }
  context.textBaseline = "top";
  if (!style.highlight) {
    context.fillStyle = colors.normal;
    context.textAlign = "center";
    lines.forEach((line, index) => {
      context.fillText(line, stage.width / 2, y + verticalPadding + index * lineHeight);
    });
    context.restore();
    return;
  }

  const active = activeCaptionWord(beat.narration, localTime, beat.duration, true);
  let wordIndex = 0;
  context.textAlign = "left";
  lines.forEach((line, lineIndex) => {
    const words = captionWords(line);
    let wordX = stage.width / 2 - context.measureText(line).width / 2;
    const wordY = y + verticalPadding + lineIndex * lineHeight;
    words.forEach((word, index) => {
      context.fillStyle = wordIndex === active ? colors.highlight : colors.normal;
      context.fillText(word, wordX, wordY);
      wordX += context.measureText(`${word}${index < words.length - 1 ? " " : ""}`).width;
      wordIndex += 1;
    });
  });
  context.restore();
}

/** Draw a deterministic frame in the same stage coordinate system as the SVG player. */
export function drawSceneFrame(
  context: CanvasRenderingContext2D,
  scene: Scene,
  time: number,
  width: number,
  height: number,
  captions: boolean,
  images?: Map<string, HTMLImageElement>,
): void {
  const sample = sampleScene(scene, time);
  const stage = stageDimensions(scene.aspectRatio);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
  context.clearRect(0, 0, width, height);
  context.scale(width / stage.width, height / stage.height);

  context.fillStyle = scene.palette.background;
  context.fillRect(0, 0, stage.width, stage.height);
  const gradient = context.createRadialGradient(
    stage.width * 0.85,
    stage.height * 0.04,
    0,
    stage.width * 0.85,
    stage.height * 0.04,
    stage.width * 0.95,
  );
  gradient.addColorStop(0, colorWithAlpha(scene.palette.accent, 0.12));
  gradient.addColorStop(0.48, colorWithAlpha(scene.palette.background, 0));
  gradient.addColorStop(1, colorWithAlpha(scene.palette.background, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, stage.width, stage.height);

  context.save();
  if (sample.beat.camera) {
    const camera = sampleTransform(sample.beat.camera, sample.localTime);
    context.translate(stage.width / 2, stage.height / 2);
    context.scale(camera.scale, camera.scale);
    context.translate(-camera.x, -camera.y);
  }
  for (const element of sample.beat.elements) {
    drawElement(context, element, sample.localTime, images);
  }
  context.restore();
  const logo = brandLogoLayout(scene);
  if (scene.brandLogo && logo) {
    const image = images?.get(scene.brandLogo.src);
    if (!image) throw new Error("The brand logo is not available for export");
    context.drawImage(image, logo.x - logo.width / 2, logo.y - logo.height / 2, logo.width, logo.height);
  }
  if (captions && scene.captions) drawCaptions(context, scene, sample.beat, sample.localTime, stage);
  context.restore();
}

function cancelledError(): Error {
  const error = new Error("Video export cancelled");
  error.name = "AbortError";
  return error;
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw cancelledError();
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(typeof error === "string" ? error : "The video encoder failed");
}

async function writeFrames(
  scene: Scene,
  options: VideoExportOptions,
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  writeFrame: (frameIndex: number) => void | Promise<void>,
): Promise<void> {
  const frameCount = videoFrameCount(scene, options.fps);
  options.onStage?.("rendering");
  for (let index = 0; index < frameCount; index += 1) {
    throwIfCancelled(options.signal);
    // The last frame explicitly holds the resolved ending for one frame interval.
    const time = index === frameCount - 1 ? scene.duration : index / options.fps;
    drawSceneFrame(context, scene, time, width, height, options.captions, options.spriteImages);
    await writeFrame(index);
    throwIfCancelled(options.signal);
    const progressStart = options.audioSamples ? 0.05 : 0;
    options.onProgress?.(progressStart + ((index + 1) / frameCount) * (0.95 - progressStart));
    // Yield so progress, cancellation, and encoder backpressure stay responsive.
    await yieldToBrowser();
  }
}

async function beginFinalizing(options: VideoExportOptions): Promise<void> {
  options.onStage?.("finalizing");
  options.onProgress?.(0.97);
  await yieldToBrowser();
  throwIfCancelled(options.signal);
}

interface EncodedMediaSink extends AudioChunkSink {
  addChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata): void;
  finish(durationSeconds: number): ArrayBuffer;
}

async function createMediaSink(
  format: VideoFormat,
  config: VideoEncoderConfig,
  audioConfig: NarrationAudioEncoderConfig | null,
  width: number,
  height: number,
  fps: VideoFps,
): Promise<EncodedMediaSink> {
  if (format === "mp4") {
    const { ArrayBufferTarget, Muxer } = await import("mp4-muxer");
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      // Keep the fine-grained default timescale so a short final frame retains its exact duration.
      video: { codec: "avc", width, height },
      audio: audioConfig ? {
        codec: audioConfig.muxerCodec,
        numberOfChannels: 1,
        sampleRate: NARRATION_SAMPLE_RATE,
      } : undefined,
      fastStart: "in-memory",
      firstTimestampBehavior: "strict",
    });
    return {
      addChunk: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      addAudioChunk: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      finish: () => {
        muxer.finalize();
        return muxer.target.buffer;
      },
    };
  }

  if (audioConfig && audioConfig.muxerCodec !== "opus") {
    throw new Error("WebM narration requires Opus audio support");
  }
  const { ArrayBufferTarget, Muxer } = await import("webm-muxer");
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: config.codec === "vp8" ? "V_VP8" : "V_VP9",
      width,
      height,
      frameRate: fps,
      alpha: false,
    },
    audio: audioConfig ? {
      codec: "A_OPUS",
      numberOfChannels: 1,
      sampleRate: NARRATION_SAMPLE_RATE,
    } : undefined,
    firstTimestampBehavior: "strict",
  });
  return {
    addChunk: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    addAudioChunk: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    finish: (durationSeconds) => {
      muxer.finalize();
      const buffer = muxer.target.buffer;
      patchWebmDuration(buffer, durationSeconds);
      return buffer;
    },
  };
}

async function renderWebCodecs(
  scene: Scene,
  options: VideoExportOptions,
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): Promise<{ blob: Blob; audioCodec: NarrationAudioCodec | null }> {
  const config = options.format === "mp4"
    ? await selectMp4EncoderConfig(options.resolution, options.fps, undefined, scene.aspectRatio, options.bitrate)
    : await selectWebmEncoderConfig(options.resolution, options.fps, undefined, scene.aspectRatio, options.bitrate);
  throwIfCancelled(options.signal);
  if (!config) {
    const format = options.format === "mp4" ? "MP4" : "WebM";
    throw new Error(`This browser cannot encode ${format} at ${width}×${height}/${options.fps} fps. Choose another setting or container.`);
  }
  const audioConfig = options.audioSamples
    ? await selectNarrationAudioConfig(options.format)
    : null;
  throwIfCancelled(options.signal);
  if (options.audioSamples && !audioConfig) {
    throw new Error(`This browser cannot encode narration audio in ${options.format === "mp4" ? "MP4" : "WebM"}. Choose silent export or another browser.`);
  }
  if (options.audioSamples && options.audioSamples.length !== Math.round(scene.duration * NARRATION_SAMPLE_RATE)) {
    throw new Error("Narration samples do not match the exact scene duration");
  }
  const sink = await createMediaSink(options.format, config, audioConfig, width, height, options.fps);
  throwIfCancelled(options.signal);
  let audioCodec: NarrationAudioCodec | null = null;
  if (options.audioSamples && audioConfig) {
    options.onStage?.("audio");
    audioCodec = await encodeNarrationTrack(
      options.audioSamples,
      scene.duration,
      audioConfig,
      sink,
      options.signal,
      (progress) => options.onProgress?.(progress * 0.05),
    );
  }
  throwIfCancelled(options.signal);
  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        sink.addChunk(chunk, meta);
      } catch (error) {
        encoderError = asError(error);
      }
    },
    error: (error) => { encoderError = asError(error); },
  });
  const throwIfEncoderFailed = () => {
    if (encoderError) throw encoderError;
  };

  try {
    encoder.configure(config);
    await writeFrames(scene, options, context, width, height, async (frameIndex) => {
      throwIfEncoderFailed();
      const timing = videoFrameTiming(frameIndex, options.fps, scene.duration);
      const frame = new VideoFrame(canvas, timing);
      try {
        encoder.encode(frame, { keyFrame: frameIndex % (options.fps * 2) === 0 });
      } finally {
        frame.close();
      }
      // Apply backpressure instead of allowing a fast render to grow the encoder queue without bound.
      while (encoder.encodeQueueSize > 4) {
        throwIfCancelled(options.signal);
        throwIfEncoderFailed();
        await new Promise((resolve) => setTimeout(resolve, 4));
      }
    });
    await beginFinalizing(options);
    throwIfEncoderFailed();
    await encoder.flush();
    throwIfCancelled(options.signal);
    throwIfEncoderFailed();
    const data = sink.finish(scene.duration);
    const blob = new Blob([data], { type: options.format === "mp4" ? "video/mp4" : "video/webm" });
    return { blob, audioCodec };
  } finally {
    if (encoder.state !== "closed") {
      try {
        encoder.close();
      } catch {
        // Preserve the original rendering or cancellation error.
      }
    }
  }
}

function collectSpriteSources(elements: readonly Element[]): string[] {
  const sources: string[] = [];
  for (const element of elements) {
    if (element.type === "sprite") sources.push(element.src);
    else if (element.type === "group") sources.push(...collectSpriteSources(element.children));
  }
  return sources;
}

async function loadSpriteImages(scene: Scene): Promise<Map<string, HTMLImageElement>> {
  const sources = [...new Set([
    ...scene.beats.flatMap((beat) => collectSpriteSources(beat.elements)),
    ...(scene.brandLogo ? [scene.brandLogo.src] : []),
  ])];
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(sources.map(async (source) => {
    const image = new Image();
    image.src = source;
    try {
      await image.decode();
    } catch {
      const label = source.startsWith("data:") ? "brand logo" : `sprite ${source}`;
      throw new Error(`The ${label} could not be loaded, so the video was not exported`);
    }
    images.set(source, image);
  }));
  return images;
}

/** Render exact frame timestamps locally; no real-time capture, upload, or FFmpeg install is needed. */
export async function renderSceneVideo(scene: Scene, options: VideoExportOptions): Promise<VideoExportResult> {
  scene = assertVideoExportScene(scene);
  if (!supportsVideoSettings(options.format, options.resolution, options.fps)) {
    throw new Error("Choose 720p or 1080p at 30 or 60 fps for MP4 or WebM export.");
  }
  if (options.bitrate !== undefined && (!Number.isFinite(options.bitrate) || options.bitrate < 500_000 || options.bitrate > 30_000_000)) {
    throw new Error("Choose an encoder bitrate between 0.5 and 30 Mbps.");
  }
  const support = getVideoExportSupport();
  if (!support.formats[options.format]) {
    throw new Error(`${options.format === "mp4" ? "MP4" : "WebM"} export is not supported by this browser. You can still export scene JSON.`);
  }
  if (typeof document === "undefined") throw new Error("Video export requires a browser canvas");

  const { width, height } = exportDimensions(options.resolution, scene.aspectRatio);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!context) throw new Error("CreVid could not create a canvas renderer in this browser");
  const frameCount = videoFrameCount(scene, options.fps);
  options.onStage?.("preparing");
  options.onProgress?.(0);
  const spriteImages = await loadSpriteImages(scene);
  options.spriteImages = spriteImages;
  throwIfCancelled(options.signal);
  throwIfCancelled(options.signal);
  if (document.fonts) {
    await document.fonts.ready;
    throwIfCancelled(options.signal);
  }

  try {
    const rendered = await renderWebCodecs(scene, options, canvas, context, width, height);
    const blob = rendered.blob;
    throwIfCancelled(options.signal);
    if (blob.size === 0) throw new Error("The local encoder produced an empty video");
    options.onProgress?.(1);
    return {
      blob,
      audioCodec: rendered.audioCodec,
      fileName: createVideoFileName(options.fileSuffix ? `${scene.title} ${options.fileSuffix}` : scene.title, options.format),
      format: options.format,
      mimeType: blob.type || (options.format === "mp4" ? "video/mp4" : "video/webm"),
      width,
      height,
      fps: options.fps,
      duration: scene.duration,
      frameCount,
    };
  } catch (error) {
    throw asError(error);
  }
}

export function isVideoExportCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking immediately can cancel downloads in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
