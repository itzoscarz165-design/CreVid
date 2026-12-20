import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { createDemoReply, createDemoScene } from "../shared/demo.ts";
import { assertSceneQuality, reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import { generateLiveScene, hasLiveAI, LiveAIError } from "./ai.ts";

const app = express();
app.disable("x-powered-by");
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
  const live = hasLiveAI();
  return {
    mode: live ? "live" : "demo",
    model: live ? process.env.OPENAI_MODEL || "gpt-4o-mini" : null,
    rules: "papermorph-core-v1",
    qualityGates: 6,
  };
}

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, ...publicConfig() });
});

app.get("/api/config", (_request, response) => {
  response.json(publicConfig());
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
    console.error("Chat generation failed", error instanceof Error ? error.message : "Unknown error");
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
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self' https://*.e2b.app",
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
app.listen(port, "0.0.0.0", () => {
  console.log(`CreVid ${production ? "server" : "API"} listening on http://0.0.0.0:${port} (${publicConfig().mode} mode)`);
});
