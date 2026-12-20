import { z } from "zod";
import { assertSceneQuality, SceneQualityError } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import type { QualityReport, Scene } from "../shared/scene.ts";
import { isLoopbackBaseURL } from "../shared/providers.ts";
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

const SYSTEM_PROMPT = `You are CreVid Motion AI. Turn the user's idea into a short, deterministic SVG motion scene. You follow the supplied Papermorph kit's core direction: good motion is alive, composed, true, and smooth. Plan before drawing; pair every beat with concise narration; review the result before returning it.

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
- Use 3 beats and a total runtime of 8–18 seconds. Each beat lasts 2.4–6 seconds. Beat durations must add up exactly to scene.duration. Honor a requested runtime when it is within that range.
- Use 2–8 elements per beat (10 is the schema maximum but 8 is the quality maximum). Every id is unique across the whole scene and matches ^[a-zA-Z][\\w-]{0,39}$.
- Element types are text, rect, circle, and path. Text requires text, fontSize, fontWeight, anchor (start/middle/end), and fill. Rect requires width, height, radius, fill, and optional stroke/strokeWidth. Circle requires radius, fill, and optional stroke/strokeWidth. Path requires d, fill (a hex colour or "none"), stroke, and strokeWidth. Path data uses only M, L, and Z commands (absolute or relative) so its geometry can be bounds-checked. All colours are six-digit hex values.
- Coordinates use a 1600×900 stage. x/y are the element centre (or text anchor). Rectangles and circles are drawn around their local origin; path data is also local to its transformed origin.
- Every element has 2–8 keyframes. The first is at 0; times strictly increase; no keyframe passes its beat duration; at least one keyframe in each beat lands within 0.25 seconds of the beat end. Every keyframe requires at, x, y, scale, opacity, rotation, and ease. Ease is linear, ease-out, ease-in-out, or spring and belongs to the destination segment.
- Some meaningful element is visible by 0.8 seconds in every beat. Use staggered, eased entrances and subtle continuing movement. No completely static beat, no linear-only beat, and no gap over 1.8 seconds without a keyframe. Keep motion deterministic and seekable; never use random values, wall-clock time, scripts, filters, external images, or network assets.
- Keep visible elements inside x=56…1544 and y=48…852 at sampled frames. Off-frame entrance poses must have opacity below 0.08. Avoid overlapping text and keep small props away from copy; only underlying cards or large, quiet backdrops may sit behind text. Path data may contain only M/L/Z commands, numbers, spaces, commas, periods, and minus signs; malformed geometry is rejected.
- Text is 28–96px, at most 48 characters, with at least 4.5:1 contrast against the actual surface beneath it, not only the scene background. Keep narration at 12–160 characters per beat and captions true. Use no more than two paths and 56 total keyframes per beat.
- Default to the supplied dark CreVid palette and red accent unless the user clearly requests another accessible palette. Make the subject specific to the request rather than returning generic placeholder copy.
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

async function requestCompletion(
  config: ProviderConfig,
  messages: PromptMessage[],
  options: CompletionOptions,
): Promise<string> {
  if (!config.apiKey && !isLoopbackBaseURL(config.baseURL)) {
    throw new LiveAIError("No AI API key is configured", 503);
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.apiKey) {
    if (config.authStyle === "api-key") headers["api-key"] = config.apiKey;
    else headers.Authorization = `Bearer ${config.apiKey}`;
  }

  let response: Response;
  try {
    response = await fetch(`${config.baseURL}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: options.temperature,
        [config.tokenField]: options.maxTokens,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(options.timeoutMs || (isLoopbackBaseURL(config.baseURL) ? 120_000 : 45_000)),
    });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "The AI provider timed out" : "The AI provider could not be reached";
    throw new LiveAIError(message, 502);
  }

  if (!response.ok) {
    const body = safeProviderError(await response.text(), config.apiKey);
    const status = response.status === 401 || response.status === 429 ? response.status : 502;
    throw new LiveAIError(`AI provider returned ${response.status}${body ? `: ${body}` : ""}`, status);
  }

  let payload: { choices?: { message?: { content?: unknown } }[] };
  try {
    payload = await response.json() as typeof payload;
  } catch {
    throw new LiveAIError("The AI provider returned an invalid JSON envelope", 502);
  }
  const content = textContent(payload.choices?.[0]?.message?.content).trim();
  if (!content) throw new LiveAIError("The AI provider returned an empty response. Check the model and token limit.", 502);
  return content;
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
    throw new LiveAIError("The provider responded, but not with the expected JSON. Choose a model that supports JSON mode.", 502);
  }
  return { provider: config.providerName, model: config.model };
}

export async function generateLiveScene(
  message: string,
  history: PromptMessage[],
  provider?: ProviderConfig,
): Promise<LiveResult> {
  const config = requiredProvider(provider);
  const messages: PromptMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(-6).map((item) => ({ role: item.role, content: item.content.slice(0, 2000) })),
    { role: "user", content: `Create a new motion scene for this request:\n${message.slice(0, 2000)}` },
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
