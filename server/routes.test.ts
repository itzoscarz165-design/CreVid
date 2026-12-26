import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createDemoScene } from "../shared/demo.ts";
import { enhanceMotionPrompt, MAX_PROMPT_LENGTH, titleFromPrompt } from "../shared/prompt.ts";
import type { QualityReport, Scene } from "../shared/scene.ts";
import { sceneSchema } from "../shared/scene.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
let server: ChildProcess | undefined;
let baseURL = "";
let temporaryDirectory = "";
let serverOutput = "";

before(async () => {
  temporaryDirectory = mkdtempSync(path.join(tmpdir(), "crevid-routes-"));
  const emptyEnvironment = path.join(temporaryDirectory, "empty.env");
  writeFileSync(emptyEnvironment, "");
  const reservation = createNetServer();
  await new Promise<void>((resolve) => reservation.listen(0, "127.0.0.1", resolve));
  const address = reservation.address();
  assert.ok(address && typeof address === "object");
  const { port } = address;
  await new Promise<void>((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "test",
    HOST: "127.0.0.1",
    PORT: String(port),
    DOTENV_CONFIG_PATH: emptyEnvironment,
    CREVID_PROVIDER_CONFIG: path.join(temporaryDirectory, "provider.json"),
    CREVID_NARRATION_CONFIG: path.join(temporaryDirectory, "narration.json"),
  };
  for (const key of [
    "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL", "OPENAI_PROVIDER", "OPENAI_API_STYLE",
    "OPENAI_AUTH_STYLE", "OPENAI_TOKEN_FIELD", "OPENAI_RESPONSE_FORMAT", "OPENAI_TEMPERATURE_MODE",
    "OPENAI_REASONING_EFFORT", "NARRATION_API_KEY", "NARRATION_BASE_URL",
    "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY",
  ]) delete env[key];

  server = spawn(process.execPath, [path.join(root, "node_modules/tsx/dist/cli.mjs"), path.join(root, "server/index.ts")], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", (chunk) => { serverOutput += chunk; });
  server.stderr?.on("data", (chunk) => { serverOutput += chunk; });
  baseURL = `http://127.0.0.1:${port}`;

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) break;
    try {
      const response = await fetch(`${baseURL}/api/health`);
      if (response.ok) {
        const health = await response.json() as { mode?: string };
        assert.equal(health.mode, "demo", "route tests must not use a configured live provider");
        return;
      }
    } catch {
      // The listener may not be ready yet.
    }
    await delay(50);
  }
  throw new Error(`Isolated CreVid server did not start\n${serverOutput}`);
});

after(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    const forceStop = setTimeout(() => server?.kill("SIGKILL"), 2000);
    server.kill("SIGTERM");
    await exited;
    clearTimeout(forceStop);
  }
  if (temporaryDirectory) rmSync(temporaryDirectory, { recursive: true, force: true });
});

async function post(route: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${baseURL}${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

interface ChatPayload {
  reply?: string;
  scene?: Scene;
  quality?: QualityReport;
  mode?: string;
  error?: string;
}

test("chat route applies the shared enhancer once without changing deterministic scenes", async () => {
  const prompt = "Make a playful 12-second product launch for a creative app";
  const original = await post("/api/chat", { message: prompt, history: [] });
  const enhanced = await post("/api/chat", { message: enhanceMotionPrompt(prompt), history: [] });
  assert.equal(original.status, 200, JSON.stringify(original.body));
  assert.equal(enhanced.status, 200, JSON.stringify(enhanced.body));
  const first = original.body as ChatPayload;
  const second = enhanced.body as ChatPayload;
  assert.equal(first.mode, "demo");
  const expectedScene = JSON.parse(JSON.stringify(createDemoScene(prompt))) as Scene;
  assert.deepEqual(first.scene, expectedScene);
  assert.deepEqual(second.scene, first.scene);
  assert.equal(second.reply, first.reply);
  assert.equal(first.scene?.title, titleFromPrompt(prompt));
  assert.deepEqual(second.quality?.checks, first.quality?.checks);
});

test("chat route still rejects messages over the shared limit", async () => {
  const response = await post("/api/chat", { message: "W".repeat(MAX_PROMPT_LENGTH + 1), history: [] });
  assert.equal(response.status, 400);
  assert.match((response.body as ChatPayload).error ?? "", /4,000 characters/);
});

function springOvershootScene(): Scene {
  const scene = structuredClone(createDemoScene("A product launch"));
  const beat = scene.beats[0];
  const tile = beat.elements.find((element) => element.id === "opening-tile");
  assert.ok(tile?.type === "rect");
  tile.id = "spring-overshoot";
  tile.width = 100;
  tile.height = 100;
  tile.keyframes = [
    { at: 0, x: 1400, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
    { at: 0.1, x: 1400, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
    { at: 0.2, x: 1490, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "spring" },
    { at: beat.duration, x: 1490, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
  ];
  for (const element of beat.elements) {
    if (element === tile) continue;
    element.keyframes = element.keyframes.map((frame) => ({ ...frame, opacity: 0 }));
  }
  assert.doesNotThrow(() => sceneSchema.parse(scene));
  return scene;
}

function visibleDeadHoldScene(): Scene {
  const scene = structuredClone(createDemoScene("A product launch"));
  for (const beat of scene.beats) {
    for (const element of beat.elements) {
      const first = element.keyframes[0];
      const settled = element.keyframes[element.keyframes.length - 1];
      const times = [0, 0.5];
      for (let time = 1.5; time < beat.duration; time += 1) times.push(time);
      times.push(beat.duration);
      element.keyframes = times.map((at, index) => ({
        ...(index === 0 ? first : settled),
        at,
        ease: index === 1 ? "ease-out" as const : "linear" as const,
      }));
    }
  }
  assert.doesNotThrow(() => sceneSchema.parse(scene));
  return scene;
}

async function assertQualityFailure(scene: Scene, id: string, detail: RegExp) {
  const response = await post("/api/quality", { scene });
  assert.equal(response.status, 422, JSON.stringify(response.body));
  const report = (response.body as { quality?: QualityReport }).quality;
  const check = report?.checks.find((item) => item.id === id);
  assert.equal(check?.status, "fail", JSON.stringify(report));
  assert.match(check?.detail ?? "", detail);
}

test("quality route rejects spring overshoot between safe authoring keys", async () => {
  await assertQualityFailure(springOvershootScene(), "composition", /spring-overshoot leaves the safe frame/);
});

test("quality route rejects rendered dead holds despite frequent static keys", async () => {
  await assertQualityFailure(visibleDeadHoldScene(), "motion", /visible dead hold/);
});
