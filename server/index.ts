import "dotenv/config";
import express from "express";
import type { Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { createDemoReply, createDemoScene } from "../shared/demo.ts";
import { assertSceneQuality, reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import { generateLiveScene, hasLiveAI, LiveAIError, testProviderConnection } from "./ai.ts";
import {
  deleteProviderConfig,
  getPublicProviderSettings,
  ProviderSetupError,
  resolveProviderTestConfig,
  saveProviderConfig,
} from "./provider.ts";
import { localRequestGuard } from "./security.ts";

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
    message: z.string().trim().min(2).max(2000),
    history: historySchema.max(12).default([]),
  })
  .strict();

function publicConfig() {
  try {
    return { ...getPublicProviderSettings(), rules: "papermorph-core-v1", qualityGates: 6 };
  } catch (error) {
    return {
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
      rules: "papermorph-core-v1",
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

app.post("/api/chat", async (request, response) => {
  const parsed = chatSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Send a message between 2 and 2,000 characters", details: parsed.error.issues });
    return;
  }

  try {
    if (!hasLiveAI()) {
      const scene = createDemoScene(parsed.data.message);
      const quality = assertSceneQuality(scene);
      response.json({ reply: createDemoReply(scene), scene, quality, mode: "demo" });
      return;
    }

    const result = await generateLiveScene(parsed.data.message, parsed.data.history);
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
  app.use(
    (_request, response, next) => {
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
      response.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self' https://*.e2b.app",
      );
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
