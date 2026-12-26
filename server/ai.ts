import { z } from "zod";
import { assertSceneQuality, SceneQualityError } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import type { QualityReport, Scene } from "../shared/scene.ts";
import { isLoopbackBaseURL } from "../shared/providers.ts";
import { enhanceMotionPrompt, isEnhancedPrompt, MAX_PROMPT_LENGTH } from "../shared/prompt.ts";
import { getProviderConfig, ProviderSetupError } from "./provider.ts";
import type { ProviderConfig } from "./provider.ts";

const responseSchema = z
  .object({
    reply: z.string().min(8).max(400),
    scene: sceneSchema,
  })
  .strict();

interface PromptMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LiveResult {
  reply: string;
  scene: Scene;
  quality: QualityReport;
}

export class LiveAIError extends Error {
  status: number;
  quality?: QualityReport;

  constructor(message: string, status = 502, quality?: QualityReport) {
    super(message);
    this.name = "LiveAIError";
    this.status = status;
    this.quality = quality;
  }
}

const SYSTEM_PROMPT = `You are CreVid Motion AI. Turn the user's idea into a short, deterministic SVG motion scene. Follow the CreVid Motion Standard: good motion is alive, composed, true, and smooth. Plan before drawing; pair every beat with concise narration; review the result before returning it.

Return ONLY one JSON object with exactly two keys: "reply" and "scene". "reply" is one or two friendly sentences (8–400 characters). "scene" must match this contract exactly, with no additional keys:
{
  "version": 1,
  "title": "3–64 characters",
  "summary": "10–180 characters",
  "duration": 11.4,
  "aspectRatio": "16:9",
  "captions": true,
  "palette": { "background": "#111113", "foreground": "#F5F3EF", "accent": "#FF624D", "muted": "#A2A2AC" },
  "beats": [
    {
      "id": "opening",
      "title": "Opening statement",
      "narration": "12–160 characters",
      "duration": 3.6,
      "elements": [
        {
          "id": "opening-title",
          "type": "text",
          "text": "Readable copy",
          "fontSize": 64,
          "fontWeight": 650,
          "anchor": "middle",
          "fill": "#F5F3EF",
          "keyframes": [
            { "at": 0, "x": 800, "y": 440, "scale": 0.96, "opacity": 0, "rotation": 0, "ease": "linear" },
            { "at": 0.7, "x": 800, "y": 405, "scale": 1, "opacity": 1, "rotation": 0, "ease": "ease-out" },
            { "at": 3.6, "x": 800, "y": 400, "scale": 1, "opacity": 1, "rotation": 0, "ease": "ease-in-out" }
          ]
        }
      ]
    }
  ]
}

Rules:
- Choose the format from the request and state it in "format". A normal motion spot is "spot" and landscape ("aspectRatio": "16:9", a 1600×900 stage) with 2–4 beats and an 8–18 second runtime. When the user asks for a paper-cut, cut-paper, collage, stop-motion, vertical, portrait, TikTok/Reels/shorts, or 9:16 piece, build a paper-cut vertical: "format": "paper", "aspectRatio": "9:16" (a 900×1600 stage), 4 beats, and a 16–30 second runtime. When the user asks for a paper puppet, jointed or articulated character, marionette, or an animated cut-out character short, build a paper-puppet short instead: "format": "puppet", "aspectRatio": "9:16", 4–12 beats, and a 20–90 second runtime. Character/puppet wording takes precedence over the flat paper-cut default.
- For explicit TikTok, Reels, Shorts, or short-form requests, use the vertical stage and pace the piece as a feed video: open with a concise high-contrast hook in the camera-visible upper band, use short chapter labels where they do not cover the action, keep captions clear of the lower interface area, and end with a readable follow or creation CTA. Give the main action a brief anticipation and a damped landing or secondary follow-through. Do not place text outside the zoomed camera view.
- Beat durations are 2.4–8 seconds each and must add up exactly to scene.duration. Honor a requested runtime inside the range for the chosen format.
- For spot and paper-cut scenes, use 2–8 elements per beat (10 is the schema maximum but 8 is the quality maximum), no more than two paths, and 56 total keyframes per beat. Puppet scenes follow their specific budget below. Every id is unique across the whole scene and matches ^[a-zA-Z][\\w-]{0,39}$.
- Element types are text, rect, circle, and path. Text requires text, fontSize, fontWeight, anchor (start/middle/end), and fill. Rect requires width, height, radius, fill, and optional stroke/strokeWidth. Circle requires radius, fill, and optional stroke/strokeWidth. Path requires d, fill (a hex colour or "none"), stroke, and strokeWidth. Path data uses only M, L, and Z commands (absolute or relative) so its geometry can be bounds-checked. All colours are six-digit hex values.
- Coordinates use the stage for the chosen format: 1600×900 landscape, or 900×1600 portrait. x/y are the element centre (or text anchor). Rectangles and circles are drawn around their local origin; path data is also local to its transformed origin. An element is authored in its stage's own units, so never reuse landscape coordinates in a vertical scene.
- Every element has 2–8 keyframes. The first is at 0; times strictly increase; no keyframe passes its beat duration; at least one keyframe in each beat lands within 0.25 seconds of the beat end. Every keyframe requires at, x, y, scale, opacity, rotation, and ease. Ease is linear, ease-out, ease-in-out, or spring and belongs to the destination segment.
- Before authoring keyframes, plan each beat as a tiny shot: subject and action, entrance, one dominant movement, secondary follow-through, and final pose. Use ease-out for entrances, ease-in-out for travel, and spring only for controlled overshoot that settles cleanly. Do not add decorative motion that competes with the message.
- Some meaningful element is visible by 0.8 seconds in every beat. Use staggered, eased entrances and subtle continuing movement. No completely static beat, no linear-only beat, and no visible dead hold over 1.8 seconds. Keep motion deterministic and seekable; never use random values, wall-clock time, scripts, filters, external images, or network assets.
- Keep visible elements inside the format's title-safe frame at sampled frames: x=56…1544 and y=48…852 on the 1600×900 stage, or x=56…844 and y=48…1552 on the 900×1600 stage. Off-frame entrance poses must have opacity below 0.08. Avoid overlapping text and keep small props away from copy; only underlying cards or large, quiet backdrops may sit behind text. Path data may contain only M/L/Z commands, numbers, spaces, commas, periods, and minus signs; malformed geometry is rejected.
- Text is 28–96px, at most 48 characters, with at least 4.5:1 contrast against the actual surface beneath it, not only the scene background. Keep text separated and readable throughout entrances and transitions, not only at a midpoint; moving panels must not create a low-contrast surface beneath copy. Keep narration at 12–160 characters per beat and captions true.
- Paper-cut verticals are built from flat sheets, not sketches: warm paper stock (for example background #F4EAD8, foreground #241D16, accent #A83E26, muted #6E5D48), sheet fills near #FFFDF7/#EFE0C4, a darker offset rectangle behind each sheet as a cast shadow, slight hand-cut rotation (about -2° to 2°), and small sliding moves with staggered entrances so pieces layer over each other. Keep whole words on one text element; split long subjects into at most two short lines rather than shrinking type below 28px.
- Paper-puppet shorts are rigged, not flat. Build the character as a group joint ("puppet") with head, arm-left/arm-right, and leg-left/leg-right joints; nest forearm and shin joints for elbows and knees, with hands and feet overlapping the next segment. A joint's rotation carries its parts, so children write x/y in the joint's own local frame, where the pivot sits at 0,0. Rotate the joint to swing a limb, not the part inside it, and keep paint overlapping every pivot so the joint never opens a gap. Give walks real root travel and alternating secondary joint bends. Groups nest at most three deep, a beat holds at most 40 elements counting every joint part, at most 240 keyframes including the camera, and at most 8 paths.
- A puppet shot may carry a camera: give each beat "camera", an array of the same keyframe shape, where x/y is the view centre in stage units and scale 1 or more zooms in. Every pan and zoom must keep the whole view inside the stage, so clamp the centre between half a view-width from each edge, and drive motion with the camera as well as the rig. Scenery sits behind the rig in layers (sky, far hill, near hill, ground) drifting at different speeds for parallax, while the rig stays readable in the middle band of the frame.
- Cut-out art may be a sprite: {"type": "sprite", "src": "/assets/name.png", "width": 600, "height": 400}. Sprites must point at a local image under /assets with a .png, .jpg, .jpeg, .webp, or .svg extension, never an external URL; give the width and height you want it drawn at, and prop sprite art with vector joints rather than leaning on the image for the character.
- Default to the supplied dark CreVid palette and red accent for landscape spots unless the user clearly requests another accessible palette. Make the subject specific to the request rather than returning generic placeholder copy.
- Before responding, silently check timeline math, safe composition, prop collisions, opening visibility, easing, dead holds, surface-aware text contrast, caption copy, and render budget. If any check fails, fix the JSON before returning it.`;

function errorDetail(error: unknown): string {
  if (error instanceof SceneQualityError) {
    return error.report.checks
      .filter((check) => check.status === "fail")
      .map((check) => `${check.label}: ${check.detail}`)
      .join("\n");
  }
  if (error instanceof z.ZodError) {
    return error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n").slice(0, 3000);
  }
  return error instanceof Error ? error.message : "Unknown validation error";
}

interface CompletionOptions {
  maxTokens: number;
  temperature: number;
  timeoutMs?: number;
}

function textContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text;
      return "";
    }).join("");
  }
  return "";
}

function normalizedJSON(content: string): string {
  return content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

function safeProviderError(body: string, apiKey: string): string {
  const redacted = apiKey ? body.split(apiKey).join("[redacted]") : body;
  return redacted.replace(/[\r\n\t]+/g, " ").slice(0, 240);
}

async function requestProvider(
  config: ProviderConfig,
  suffix: string,
  body: unknown,
  timeoutMs?: number,
): Promise<unknown> {
  if (!config.apiKey && !isLoopbackBaseURL(config.baseURL)) {
    throw new LiveAIError("No AI API key is configured", 503);
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.apiKey) {
    if (config.authStyle === "api-key") headers["api-key"] = config.apiKey;
    else if (config.authStyle === "x-goog-api-key") headers["x-goog-api-key"] = config.apiKey;
    else headers.Authorization = `Bearer ${config.apiKey}`;
  }

  let response: Response;
  try {
    response = await fetch(`${config.baseURL}${suffix}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs || (isLoopbackBaseURL(config.baseURL) ? 120_000 : 45_000)),
    });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "The AI provider timed out" : "The AI provider could not be reached";
    throw new LiveAIError(message, 502);
  }

  if (!response.ok) {
    const responseBody = safeProviderError(await response.text(), config.apiKey);
    const status = [400, 401, 402, 403, 404, 409, 429].includes(response.status) ? response.status : 502;
    throw new LiveAIError(`AI provider returned ${response.status}${responseBody ? `: ${responseBody}` : ""}`, status);
  }

  try {
    return await response.json();
  } catch {
    throw new LiveAIError("The AI provider returned an invalid JSON envelope", 502);
  }
}

function requiredContent(content: unknown): string {
  const text = textContent(content).trim();
  if (!text) throw new LiveAIError("The AI provider returned an empty response. Check the model, reasoning settings, and token limit.", 502);
  return text;
}

async function requestOpenAICompletion(
  config: ProviderConfig,
  messages: PromptMessage[],
  options: CompletionOptions,
): Promise<string> {
  const payload = await requestProvider(config, "/chat/completions", {
    model: config.model,
    messages,
    ...(config.temperatureMode === "omit" ? {} : { temperature: options.temperature }),
    ...(config.reasoningEffort === "default" ? {} : { reasoning_effort: config.reasoningEffort }),
    [config.tokenField]: options.maxTokens,
    ...(config.responseFormat === "json_object" ? { response_format: { type: "json_object" } } : {}),
  }, options.timeoutMs) as { choices?: { message?: { content?: unknown } }[] };
  return requiredContent(payload.choices?.[0]?.message?.content);
}

async function requestGeminiCompletion(
  config: ProviderConfig,
  messages: PromptMessage[],
  options: CompletionOptions,
): Promise<string> {
  const system = messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
  const contents = messages.filter((message) => message.role !== "system").map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));
  const generationConfig: Record<string, unknown> = { maxOutputTokens: options.maxTokens };
  if (config.temperatureMode !== "omit") generationConfig.temperature = options.temperature;
  if (config.responseFormat === "json_object") generationConfig.responseMimeType = "application/json";

  const payload = await requestProvider(config, `/models/${encodeURIComponent(config.model)}:generateContent`, {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    generationConfig,
  }, options.timeoutMs) as { candidates?: { content?: { parts?: unknown } }[] };
  return requiredContent(payload.candidates?.[0]?.content?.parts);
}

async function requestCompletion(
  config: ProviderConfig,
  messages: PromptMessage[],
  options: CompletionOptions,
): Promise<string> {
  if (config.apiStyle === "gemini-generate") {
    if (config.reasoningEffort !== "default") {
      throw new LiveAIError("OpenAI-style reasoning_effort cannot be used with native Gemini GenerateContent. Set Reasoning effort to Provider default.", 400);
    }
    return requestGeminiCompletion(config, messages, options);
  }
  return requestOpenAICompletion(config, messages, options);
}

function parseResponse(content: string): LiveResult {
  const parsed = responseSchema.parse(JSON.parse(normalizedJSON(content)));
  const quality = assertSceneQuality(parsed.scene);
  return { reply: parsed.reply, scene: parsed.scene, quality };
}

export function hasLiveAI(): boolean {
  return Boolean(getProviderConfig());
}

function requiredProvider(config?: ProviderConfig): ProviderConfig {
  const resolved = config || getProviderConfig();
  if (!resolved) throw new ProviderSetupError("No AI provider is configured. Open AI Connection to add one.", 503);
  return resolved;
}

export async function testProviderConnection(config: ProviderConfig): Promise<{ provider: string; model: string }> {
  const content = await requestCompletion(requiredProvider(config), [
    { role: "system", content: "You are a connection test. Return only a valid JSON object." },
    { role: "user", content: "Return exactly this JSON object: {\"ok\":true}" },
  ], { maxTokens: 128, temperature: 0, timeoutMs: 30_000 });
  try {
    const parsed = JSON.parse(normalizedJSON(content)) as { ok?: unknown };
    if (parsed.ok !== true) throw new Error("Unexpected response");
  } catch {
    throw new LiveAIError("The provider responded, but not with the expected JSON. Choose a capable model and enable JSON mode, or check the prompt-only model’s output.", 502);
  }
  return { provider: config.providerName, model: config.model };
}

export async function generateLiveScene(
  message: string,
  history: PromptMessage[],
  provider?: ProviderConfig,
): Promise<LiveResult> {
  const config = requiredProvider(provider);
  const directedMessage = enhanceMotionPrompt(message);
  const messages: PromptMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(-6).map((item) => ({
      role: item.role,
      content: (item.role === "user" ? enhanceMotionPrompt(item.content) : item.content).slice(0, MAX_PROMPT_LENGTH),
    })),
    { role: "user", content: `Create a new motion scene for this request${isEnhancedPrompt(directedMessage) ? ". Follow the appended CreVid motion direction" : ""}; preserve every explicit constraint:\n${directedMessage.slice(0, MAX_PROMPT_LENGTH)}` },
  ];

  let lastError: unknown;
  let lastQuality: QualityReport | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const content = await requestCompletion(config, messages, { maxTokens: 3200, temperature: 0.4 });
      const result = parseResponse(content);
      return result;
    } catch (error) {
      lastError = error;
      if (error instanceof LiveAIError) throw error;
      if (error instanceof SceneQualityError) lastQuality = error.report;
      const detail = errorDetail(error);
      messages.push(
        { role: "assistant", content: attempt === 0 ? "I returned an invalid scene." : "I could not repair the scene." },
        {
          role: "user",
          content: `Your previous JSON failed CreVid validation. Repair it and return ONLY the complete corrected JSON object.\n${detail}`,
        },
      );
    }
  }

  throw new LiveAIError(`The AI result failed validation after one repair: ${errorDetail(lastError)}`, 422, lastQuality);
}
