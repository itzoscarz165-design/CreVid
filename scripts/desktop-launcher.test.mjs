import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  browserCommand,
  isCrevidHealthy,
  openDesktopBrowser,
  parseDesktopPort,
  readDesktopConfig,
  startDesktopServer,
  stopDesktopServer,
  waitForHealth,
} from "./desktop-launcher.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const startScriptName = path.join("scripts", "start-production.mjs");
const noWait = async () => {};

async function temporaryDirectory(prefix) {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

async function createAppFixture() {
  const root = await temporaryDirectory("crevid-desktop-runtime-");
  try {
    const filter = (source) => !source.endsWith(".test.ts");
    await Promise.all([
      cp(path.join(projectRoot, "server"), path.join(root, "server"), { recursive: true, filter }),
      cp(path.join(projectRoot, "shared"), path.join(root, "shared"), { recursive: true, filter }),
    ]);
    await mkdir(path.join(root, "scripts"), { recursive: true });
    await mkdir(path.join(root, "dist"), { recursive: true });
    await Promise.all([
      copyFile(path.join(projectRoot, "package.json"), path.join(root, "package.json")),
      copyFile(path.join(projectRoot, startScriptName), path.join(root, startScriptName)),
      writeFile(path.join(root, "dist", "index.html"), "<!doctype html><title>CreVid launcher fixture</title><p>fixture-build</p>"),
      symlink(path.join(projectRoot, "node_modules"), path.join(root, "node_modules"), process.platform === "win32" ? "junction" : "dir"),
    ]);
    return { root, stateDir: path.join(root, "isolated-state") };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

function isolatedEnv(root, port) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(OPENAI_|NARRATION_|SUPABASE_|CREVID_)/.test(key)) delete env[key];
  }
  return {
    ...env,
    HOST: "0.0.0.0",
    PORT: String(port),
    OPENAI_PROVIDER: "gemini-native",
    OPENAI_API_KEY: "",
    OPENAI_BASE_URL: "https://generativelanguage.googleapis.com/v1beta",
    OPENAI_MODEL: "gemini-3.5-flash-lite",
    OPENAI_API_STYLE: "gemini-generate",
    OPENAI_AUTH_STYLE: "x-goog-api-key",
    NARRATION_PROVIDER: "gemini",
    NARRATION_API_KEY: "",
    NARRATION_BASE_URL: "https://generativelanguage.googleapis.com/v1beta",
    NARRATION_MODEL: "gemini-3.8-flash-lite-tts",
    NARRATION_API_STYLE: "gemini-interactions",
    NARRATION_AUTH_STYLE: "x-goog-api-key",
    CREVID_PROVIDER_CONFIG: path.join(root, "isolated-provider.json"),
    CREVID_NARRATION_CONFIG: path.join(root, "isolated-narration.json"),
    CREVID_ALLOWED_HOSTS: "",
  };
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const { port } = address;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function registerServerCleanup(t, root, stateDir) {
  t.after(async () => {
    await stopDesktopServer({ root, stateDir, timeoutMs: 2000 }).catch(() => {});
    await rm(root, { recursive: true, force: true });
  });
}

test("desktop port and environment parsing preserves configuration but forces loopback", async (t) => {
  assert.equal(parseDesktopPort(undefined), 3000);
  assert.equal(parseDesktopPort("3001"), 3001);
  for (const value of ["0", "65536", "abc", "30.5", "-1"]) {
    assert.throws(() => parseDesktopPort(value), /PORT/);
  }
  const root = await temporaryDirectory("crevid-desktop-config-");
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, ".env"), "HOST=0.0.0.0\nPORT=4123\nFILE_ONLY=value\n");
  const config = await readDesktopConfig(root, { PORT: "4124", HOST: "0.0.0.0" });
  assert.equal(config.url, "http://127.0.0.1:4124");
  assert.equal(config.childEnv.HOST, "127.0.0.1");
  assert.equal(config.childEnv.PORT, "4124");
  assert.equal(config.childEnv.NODE_ENV, "production");
  assert.equal(config.childEnv.FILE_ONLY, "value");
  const filePort = await readDesktopConfig(root, {});
  assert.equal(filePort.port, 4123);
});

test("browser commands are OS-specific and loopback-only", () => {
  const url = "http://127.0.0.1:3000";
  assert.deepEqual(browserCommand(url, "win32"), { command: "rundll32.exe", args: ["url.dll,FileProtocolHandler", url] });
  assert.deepEqual(browserCommand(url, "darwin"), { command: "open", args: [url] });
  assert.deepEqual(browserCommand(url, "linux"), { command: "xdg-open", args: [url] });
  assert.equal(browserCommand("http://[::1]:3000", "linux").command, "xdg-open");
  assert.throws(() => browserCommand("https://example.com", "linux"), /loopback/);
  assert.throws(() => browserCommand("http://192.168.1.20:3000", "linux"), /loopback/);
  assert.throws(() => browserCommand(url, "plan9"), /not supported/);
});

test("health waiting accepts only the CreVid health contract and honors early termination", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return {
      ok: true,
      json: async () => calls === 1 ? { ok: true } : { ok: true, rules: "crevid-motion-standard-v2", qualityGates: 6 },
    };
  };
  assert.equal(await waitForHealth("http://127.0.0.1:3000", { fetchImpl, sleep: noWait }), true);
  assert.equal(calls, 2);
  assert.equal(await isCrevidHealthy("http://127.0.0.1:3000", async () => ({ ok: true, json: async () => ({ ok: true }) })), false);
  assert.equal(await waitForHealth("http://127.0.0.1:3000", {
    fetchImpl: async () => ({ ok: false, json: async () => ({}) }),
    sleep: noWait,
    isStopped: () => true,
  }), false);
});

test("browser opening handles process spawn success and failure", async () => {
  class FakeChild extends EventEmitter {
    unrefCalled = false;
    unref() { this.unrefCalled = true; }
  }
  const child = new FakeChild();
  let invocation;
  const spawnProcess = (command, args, options) => {
    invocation = { command, args, options };
    queueMicrotask(() => child.emit("spawn"));
    return child;
  };
  await openDesktopBrowser("http://127.0.0.1:3000", { platform: "linux", spawnProcess });
  assert.equal(invocation.command, "xdg-open");
  assert.equal(invocation.options.detached, true);
  assert.equal(invocation.options.windowsHide, true);
  assert.equal(child.unrefCalled, true);

  const failed = new FakeChild();
  await assert.rejects(openDesktopBrowser("http://127.0.0.1:3000", {
    platform: "linux",
    spawnProcess: () => {
      queueMicrotask(() => failed.emit("error", new Error("no browser")));
      return failed;
    },
  }), /no browser/);
});

test("real isolated server starts, serves the build, is reused, and stops safely", { timeout: 30_000 }, async (t) => {
  const { root, stateDir } = await createAppFixture();
  registerServerCleanup(t, root, stateDir);
  const port = await freePort();
  const env = isolatedEnv(root, port);
  const browserUrls = [];
  const openBrowser = async (url) => { browserUrls.push(url); };
  const options = { root, stateDir, env, openBrowser, timeoutMs: 15_000 };

  const first = await startDesktopServer(options);
  assert.equal(first.status, "started");
  assert.equal(first.url, `http://127.0.0.1:${port}`);
  assert.deepEqual(browserUrls, [first.url]);
  const recordBefore = JSON.parse(await readFile(path.join(stateDir, "server.json"), "utf8"));
  assert.equal(recordBefore.pid, first.pid);
  assert.equal(recordBefore.root, root);

  const second = await startDesktopServer(options);
  assert.equal(second.status, "already-running");
  assert.deepEqual(browserUrls, [first.url, first.url]);
  const recordAfter = JSON.parse(await readFile(path.join(stateDir, "server.json"), "utf8"));
  assert.equal(recordAfter.pid, first.pid);

  const healthResponse = await fetch(`${first.url}/api/health`);
  assert.equal(healthResponse.status, 200);
  const health = await healthResponse.json();
  assert.equal(health.ok, true);
  assert.equal(health.mode, "demo");
  assert.equal(health.qualityGates, 6);
  assert.equal("apiKey" in health, false);
  assert.equal("apiKey" in health.narration, false);
  const page = await fetch(first.url);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /fixture-build/);

  const stopped = await stopDesktopServer({ root, stateDir, timeoutMs: 5000 });
  assert.equal(stopped.status, "stopped");
  await assert.rejects(fetch(`${first.url}/api/health`));
  assert.equal((await stopDesktopServer({ root, stateDir })).status, "not-running");
});

test("a browser-open failure leaves the new server tracked and stoppable", { timeout: 30_000 }, async (t) => {
  const { root, stateDir } = await createAppFixture();
  registerServerCleanup(t, root, stateDir);
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  await assert.rejects(startDesktopServer({
    root,
    stateDir,
    env: isolatedEnv(root, port),
    openBrowser: async () => { throw new Error("no browser available"); },
  }), (error) => {
    assert.ok(error.message.includes(`CreVid is running at ${url}`));
    assert.match(error.message, /browser could not be opened/);
    return true;
  });
  const record = JSON.parse(await readFile(path.join(stateDir, "server.json"), "utf8"));
  assert.ok(record.pid > 0);
  assert.equal((await stopDesktopServer({ root, stateDir })).status, "stopped");
});

test("a port owned by another HTTP service is not adopted or killed", { timeout: 15_000 }, async (t) => {
  const { root, stateDir } = await createAppFixture();
  registerServerCleanup(t, root, stateDir);
  const otherServer = http.createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ ok: true, service: "not-crevid" }));
  });
  await new Promise((resolve, reject) => {
    otherServer.once("error", reject);
    otherServer.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => otherServer.close(resolve)));
  const address = otherServer.address();
  assert.ok(address && typeof address === "object");
  let browserCalled = false;
  await assert.rejects(startDesktopServer({
    root,
    stateDir,
    env: isolatedEnv(root, address.port),
    openBrowser: async () => { browserCalled = true; },
    timeoutMs: 4000,
    sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, Math.min(milliseconds, 50))),
  }), /could not start/);
  assert.equal(browserCalled, false);
  assert.equal(otherServer.listening, true);
  const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
  assert.equal((await response.json()).service, "not-crevid");
});

test("stale PID state cannot stop an unrelated process", async (t) => {
  const root = await temporaryDirectory("crevid-desktop-stale-");
  const stateDir = path.join(root, "state");
  await mkdir(stateDir, { recursive: true });
  const unrelated = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  t.after(async () => {
    unrelated.kill("SIGTERM");
    await rm(root, { recursive: true, force: true });
  });
  await writeFile(path.join(stateDir, "server.json"), JSON.stringify({
    version: 1,
    pid: unrelated.pid,
    root,
    script: path.join(root, startScriptName),
    url: "http://127.0.0.1:3000",
  }));
  const result = await stopDesktopServer({ root, stateDir, execFileImpl: execFile });
  assert.equal(result.status, "stale");
  assert.doesNotThrow(() => process.kill(unrelated.pid, 0));
});
