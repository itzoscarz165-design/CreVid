import "dotenv/config";
import express from "express";
import type { Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { createDemoReply, createDemoScene } from "../shared/demo.ts";
import { assertSceneQuality, reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import { enhanceMotionPrompt, MAX_PROMPT_LENGTH } from "../shared/prompt.ts";
import { generateLiveScene, hasLiveAI, LiveAIError, testProviderConnection } from "./ai.ts";
import { generateNarration, NarrationAIError, testNarrationConnection } from "./narration.ts";
import { getPublicCloudSettings } from "./cloudConfig.ts";
import {
  deleteNarrationProviderConfig,
  getPublicNarrationSettings,
  NarrationSetupError,
  resolveNarrationTestConfig,
  saveNarrationProviderConfig,
} from "./narrationProvider.ts";
import {
  deleteProviderConfig,
  getPublicProviderSettings,
  ProviderSetupError,
  resolveProviderTestConfig,
  saveProviderConfig,
} from "./provider.ts";
import { localRequestGuard, productionContentSecurityPolicy } from "./security.ts";

const app = express();
app.disable("x-powered-by");
app.use(localRequestGuard);
app.use("/api", (_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "256kb" }));

const historySchema = z.array(
  z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(4000),
  }),
);

const chatSchema = z
  .object({
    message: z.string().trim().min(2).max(MAX_PROMPT_LENGTH),
    history: historySchema.max(12).default([]),
  })
  .strict();

function publicConfig() {
  const narration = getPublicNarrationSettings();
  const cloud = getPublicCloudSettings();
  try {
    return { ...getPublicProviderSettings(), narration, cloud, rules: "crevid-motion-standard-v2", qualityGates: 6 };
  } catch (error) {
    return {
      narration,
      cloud,
      mode: "demo",
      model: null,
      provider: null,
      providerName: null,
      baseURL: null,
      keySource: null,
      keyConfigured: false,
      keyRequired: true,
      authStyle: "bearer",
      tokenField: "max_tokens",
      rules: "crevid-motion-standard-v2",
      qualityGates: 6,
      setupError: error instanceof Error ? error.message : "The saved AI connection could not be read",
    };
  }
}

function sendProviderError(response: Response, error: unknown): void {
  if (error instanceof LiveAIError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof ProviderSetupError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    response.status(400).json({
      error: error.issues[0]?.message || "Check the provider connection settings",
      details: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  console.error("Provider setup failed", error instanceof Error ? error.name : "Unknown error");
  response.status(500).json({ error: "CreVid could not complete the provider request" });
}

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, ...publicConfig() });
});

app.get("/api/config", (_request, response) => {
  response.json(publicConfig());
});

app.put("/api/provider", (request, response) => {
  try {
    saveProviderConfig(request.body);
    response.json(publicConfig());
  } catch (error) {
    sendProviderError(response, error);
  }
});

app.post("/api/provider/test", async (request, response) => {
  try {
    const config = resolveProviderTestConfig(request.body);
    const result = await testProviderConnection(config);
    response.json({ ok: true, ...result });
  } catch (error) {
    sendProviderError(response, error);
  }
});

app.delete("/api/provider", (_request, response) => {
  try {
    deleteProviderConfig();
    response.json(publicConfig());
  } catch (error) {
    sendProviderError(response, error);
  }
});

function sendNarrationError(response: Response, error: unknown): void {
  if (response.destroyed || response.writableEnded) return;
  if (error instanceof NarrationAIError || error instanceof NarrationSetupError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    response.status(400).json({
      error: error.issues[0]?.message || "Check the narration connection settings",
      details: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  if (error instanceof Error && error.name === "AbortError") {
    response.status(409).json({ error: "Narration generation cancelled" });
    return;
  }
  console.error("Narration request failed", error instanceof Error ? error.name : "Unknown error");
  response.status(500).json({ error: "CreVid could not synthesize narration" });
}

app.put("/api/narration", (request, response) => {
  try {
    saveNarrationProviderConfig(request.body);
    response.json(publicConfig());
  } catch (error) {
    sendNarrationError(response, error);
  }
});

app.post("/api/narration/test", async (request, response) => {
  try {
    const config = resolveNarrationTestConfig(request.body);
    const result = await testNarrationConnection(config);
    response.json({ ok: true, ...result });
  } catch (error) {
    sendNarrationError(response, error);
  }
});

app.delete("/api/narration", (_request, response) => {
  try {
    deleteNarrationProviderConfig();
    response.json(publicConfig());
  } catch (error) {
    sendNarrationError(response, error);
  }
});

app.post("/api/narration/generate", async (request, response) => {
  const parsed = z.object({ scene: sceneSchema }).strict().safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "The scene format is invalid", details: parsed.error.issues });
    return;
  }
  const quality = reviewScene(parsed.data.scene);
  if (quality.status !== "passed") {
    response.status(422).json({ error: "Narration requires a scene that passes all six quality gates", quality });
    return;
  }
  const controller = new AbortController();
  request.on("aborted", () => controller.abort());
  response.on("close", () => { if (!response.writableEnded) controller.abort(); });
  try {
    const result = await generateNarration(parsed.data.scene, undefined, controller.signal);
    if (!controller.signal.aborted) response.json(result);
  } catch (error) {
    sendNarrationError(response, error);
  }
});

app.post("/api/chat", async (request, response) => {
  const parsed = chatSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: `Send a message between 2 and ${MAX_PROMPT_LENGTH.toLocaleString("en-US")} characters`, details: parsed.error.issues });
    return;
  }

  try {
    const directedMessage = enhanceMotionPrompt(parsed.data.message);
    if (!hasLiveAI()) {
      const scene = createDemoScene(directedMessage);
      const quality = assertSceneQuality(scene);
      response.json({ reply: createDemoReply(scene), scene, quality, mode: "demo" });
      return;
    }

    const result = await generateLiveScene(directedMessage, parsed.data.history);
    response.json({ ...result, mode: "live" });
  } catch (error) {
    if (error instanceof LiveAIError) {
      response.status(error.status).json({ error: error.message, quality: error.quality, mode: "live" });
      return;
    }
    if (error instanceof ProviderSetupError) {
      response.status(error.status).json({ error: error.message, mode: "demo" });
      return;
    }
    console.error("Chat generation failed", error instanceof Error ? error.name : "Unknown error");
    response.status(500).json({ error: "CreVid could not generate this scene. Please try again." });
  }
});

app.post("/api/quality", (request, response) => {
  const parsed = z.object({ scene: sceneSchema }).strict().safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "The scene format is invalid", details: parsed.error.issues });
    return;
  }
  const report = reviewScene(parsed.data.scene);
  response.status(report.status === "passed" ? 200 : 422).json({ quality: report });
});

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, "..");
const production = process.env.NODE_ENV === "production";

if (production) {
  const cloud = getPublicCloudSettings();
  const cloudOrigin = cloud.configured ? cloud.url : null;
  app.use(
    (_request, response, next) => {
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
      response.setHeader("Content-Security-Policy", productionContentSecurityPolicy(cloudOrigin));
      next();
    },
  );
  app.use(express.static(path.join(root, "dist"), { maxAge: "1h", etag: true }));
  app.get(/.*/, (_request, response) => {
    response.sendFile(path.join(root, "dist", "index.html"));
  });
}

const port = Number(process.env.PORT || (production ? 3000 : 3001));
const host = process.env.HOST || "0.0.0.0";
app.listen(port, host, () => {
  console.log(`CreVid ${production ? "server" : "API"} listening on http://${host}:${port} (${publicConfig().mode} mode)`);
});
