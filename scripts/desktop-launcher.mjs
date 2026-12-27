import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
export const defaultRoot = path.resolve(scriptDirectory, "..");
export const defaultStateDirectory = path.join(defaultRoot, ".crevid", "desktop");
const startScriptName = path.join("scripts", "start-production.mjs");
const healthRules = "crevid-motion-standard-v2";

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

export function parseDesktopPort(value) {
  const text = String(value ?? "3000");
  if (!/^\d+$/.test(text)) throw new Error(`Invalid CreVid PORT: ${text}`);
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`CreVid PORT must be between 1 and 65535; received ${text}`);
  }
  return port;
}

export async function readDesktopConfig(root = defaultRoot, env = process.env) {
  let fileEnvironment = {};
  try {
    fileEnvironment = dotenv.parse(await readFile(path.join(root, ".env"), "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const port = parseDesktopPort(env.PORT ?? fileEnvironment.PORT ?? "3000");
  const url = `http://127.0.0.1:${port}`;
  return {
    port,
    url,
    childEnv: {
      ...fileEnvironment,
      ...env,
      NODE_ENV: "production",
      // A desktop shortcut is deliberately local-only, even if .env contains another HOST.
      HOST: "127.0.0.1",
      PORT: String(port),
    },
  };
}

export async function isCrevidHealthy(url, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(`${url}/api/health`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.ok === true && body?.rules === healthRules && body?.qualityGates === 6;
  } catch {
    return false;
  }
}

export async function waitForHealth(url, {
  fetchImpl = fetch,
  timeoutMs = 20_000,
  intervalMs = 200,
  sleep = delay,
  isStopped = () => false,
} = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    if (await isCrevidHealthy(url, fetchImpl)) return true;
    if (isStopped()) return false;
    await sleep(intervalMs);
  }
  return isCrevidHealthy(url, fetchImpl);
}

export function browserCommand(url, platform = process.platform) {
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost", "::1", "[::1]"].includes(parsed.hostname)) {
    throw new Error("The desktop launcher can only open a loopback CreVid URL");
  }
  if (platform === "win32") {
    return { command: "rundll32.exe", args: ["url.dll,FileProtocolHandler", url] };
  }
  if (platform === "darwin") return { command: "open", args: [url] };
  if (platform === "linux") return { command: "xdg-open", args: [url] };
  throw new Error(`Desktop shortcuts are not supported on ${platform}`);
}

export async function openDesktopBrowser(url, {
  platform = process.platform,
  spawnProcess = spawn,
} = {}) {
  const { command, args } = browserCommand(url, platform);
  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      callback(value);
    };
    let child;
    try {
      child = spawnProcess(command, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
    } catch (error) {
      reject(error);
      return;
    }
    child.once("error", (error) => finish(reject, error));
    child.once("spawn", () => {
      child.unref();
      finish(resolve);
    });
  });
}

async function prepareStateDirectory(stateDir, platform) {
  await mkdir(stateDir, { recursive: true, mode: 0o700 });
  if (platform !== "win32") await fs.promises.chmod(stateDir, 0o700);
}

async function acquireStartLock(stateDir, url, { fetchImpl, timeoutMs, sleep }) {
  const lockPath = path.join(stateDir, "start.lock");
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await fs.promises.open(lockPath, "wx", 0o600);
      await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
      await handle.close();
      return async () => {
        await unlink(lockPath).catch(() => {});
      };
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }

    const lockStat = await stat(lockPath).catch(() => null);
    if (!lockStat) continue;
    if (Date.now() - lockStat.mtimeMs > timeoutMs) {
      await unlink(lockPath).catch(() => {});
      continue;
    }
    if (await waitForHealth(url, { fetchImpl, timeoutMs: Math.min(timeoutMs, 5000), sleep })) {
      return null;
    }
    throw new Error("Another CreVid launcher is already starting. Wait a few seconds and try again.");
  }
  throw new Error("CreVid could not acquire the desktop startup lock. Try again.");
}

function openServerLog(stateDir) {
  const logPath = path.join(stateDir, "server.log");
  try {
    if (fs.statSync(logPath).size > 1_000_000) fs.truncateSync(logPath, 0);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const descriptor = fs.openSync(logPath, "a", 0o600);
  fs.writeSync(descriptor, `\n--- desktop launcher ${new Date().toISOString()} ---\n`);
  return { descriptor, logPath };
}

const pidPathFor = (stateDir) => path.join(stateDir, "server.json");

async function readPidRecord(stateDir) {
  try {
    const record = JSON.parse(await readFile(pidPathFor(stateDir), "utf8"));
    if (!Number.isInteger(record?.pid) || record.pid <= 0 || typeof record?.root !== "string" || typeof record?.script !== "string") {
      throw new Error("invalid record");
    }
    return record;
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw new Error(`The CreVid desktop state file is invalid: ${pidPathFor(stateDir)}`);
  }
}

async function writePidRecord(stateDir, record) {
  const destination = pidPathFor(stateDir);
  const temporary = `${destination}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, destination);
}

async function removePidRecord(stateDir, expectedPid) {
  const current = await readPidRecord(stateDir).catch(() => null);
  if (current?.pid === expectedPid) await unlink(pidPathFor(stateDir)).catch(() => {});
}

async function openTrackedBrowser(url, openBrowser) {
  try {
    await openBrowser(url);
  } catch (error) {
    throw new Error(`CreVid is running at ${url}, but the browser could not be opened (${errorMessage(error)}). Open that address manually.`);
  }
}

export async function startDesktopServer({
  root = defaultRoot,
  stateDir = path.join(root, ".crevid", "desktop"),
  env = process.env,
  platform = process.platform,
  spawnProcess = spawn,
  openBrowser,
  fetchImpl = fetch,
  timeoutMs = 20_000,
  sleep = delay,
} = {}) {
  root = path.resolve(root);
  const { url, childEnv } = await readDesktopConfig(root, env);
  await prepareStateDirectory(stateDir, platform);
  const launchBrowser = openBrowser || ((target) => openDesktopBrowser(target, { platform, spawnProcess }));

  if (await isCrevidHealthy(url, fetchImpl)) {
    await openTrackedBrowser(url, launchBrowser);
    return { status: "already-running", url };
  }

  const releaseLock = await acquireStartLock(stateDir, url, { fetchImpl, timeoutMs, sleep });
  if (!releaseLock) {
    await openTrackedBrowser(url, launchBrowser);
    return { status: "already-running", url };
  }

  let child;
  let logDescriptor;
  let pidRecordWritten = false;
  const logPath = path.join(stateDir, "server.log");
  try {
    if (!(await pathExists(path.join(root, "dist", "index.html")))) {
      throw new Error("The production build is missing. Run npm run build or npm run desktop once, then try the icon again.");
    }
    const log = openServerLog(stateDir);
    logDescriptor = log.descriptor;
    const startScript = path.join(root, startScriptName);
    child = spawnProcess(process.execPath, ["--import", "tsx", startScript], {
      cwd: root,
      env: childEnv,
      detached: true,
      stdio: ["ignore", logDescriptor, logDescriptor],
      windowsHide: true,
    });
    fs.closeSync(logDescriptor);
    logDescriptor = undefined;

    let exitInfo = null;
    let spawnError = null;
    child.once("error", (error) => { spawnError = error; });
    child.once("exit", (code, signal) => { exitInfo = { code, signal }; });

    const ready = await waitForHealth(url, {
      fetchImpl,
      timeoutMs,
      sleep,
      isStopped: () => Boolean(exitInfo || spawnError),
    });
    if (!ready || exitInfo || spawnError) {
      // Another launcher may have won a port race. Reuse it only if it is really CreVid.
      if (await isCrevidHealthy(url, fetchImpl)) {
        await openTrackedBrowser(url, launchBrowser);
        return { status: "already-running", url };
      }
      if (child.pid && !exitInfo) {
        try { process.kill(child.pid, "SIGTERM"); } catch {}
      }
      const reason = spawnError ? errorMessage(spawnError) : "The server exited or the port is already in use.";
      throw new Error(`CreVid could not start at ${url}. ${reason} See ${logPath}`);
    }
    if (!child.pid) throw new Error(`CreVid did not provide a server process ID. See ${logPath}`);

    await writePidRecord(stateDir, {
      version: 1,
      pid: child.pid,
      root,
      script: startScript,
      url,
      createdAt: new Date().toISOString(),
    });
    pidRecordWritten = true;
    child.unref();
    await openTrackedBrowser(url, launchBrowser);
    return { status: "started", url, pid: child.pid };
  } catch (error) {
    if (child?.pid && child.exitCode === null && !child.killed && !pidRecordWritten) {
      // Clean up only an unrecorded child created by this invocation. Once the PID is
      // recorded, a browser-opening error must leave the tracked server available to Stop.
      try { process.kill(child.pid, "SIGTERM"); } catch {}
    }
    throw error;
  } finally {
    if (logDescriptor !== undefined) fs.closeSync(logDescriptor);
    await releaseLock();
  }
}

function execFileAsync(file, args, options, execFileImpl) {
  return new Promise((resolve, reject) => {
    execFileImpl(file, args, options, (error, stdout) => {
      if (error) reject(error);
      else resolve(String(stdout || ""));
    });
  });
}

export async function processCommandLine(pid, {
  platform = process.platform,
  execFileImpl = execFile,
} = {}) {
  if (!Number.isInteger(pid) || pid <= 0) return "";
  if (platform === "linux") {
    try {
      return (await readFile(`/proc/${pid}/cmdline`, "utf8")).split("\0").filter(Boolean).join(" ");
    } catch (error) {
      if (error?.code === "ENOENT") return "";
      throw error;
    }
  }
  if (platform === "win32") {
    const command = `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}").CommandLine`;
    return execFileAsync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true }, execFileImpl);
  }
  return execFileAsync("ps", ["-p", String(pid), "-o", "command="], {}, execFileImpl);
}

function processMatchesRecord(commandLine, record, platform) {
  const actual = platform === "win32" ? commandLine.toLowerCase() : commandLine;
  const expected = platform === "win32" ? record.script.toLowerCase() : record.script;
  return Boolean(actual && expected && actual.includes(expected));
}

export async function stopDesktopServer({
  root = defaultRoot,
  stateDir = path.join(root, ".crevid", "desktop"),
  platform = process.platform,
  execFileImpl = execFile,
  timeoutMs = 5000,
  sleep = delay,
} = {}) {
  root = path.resolve(root);
  const record = await readPidRecord(stateDir);
  if (!record) return { status: "not-running" };
  if (path.resolve(record.root) !== root || record.script !== path.join(root, startScriptName)) {
    throw new Error(`Refusing to stop an unrecognized process from ${pidPathFor(stateDir)}`);
  }

  const commandLine = await processCommandLine(record.pid, { platform, execFileImpl });
  if (!processMatchesRecord(commandLine, record, platform)) {
    await removePidRecord(stateDir, record.pid);
    return { status: "stale" };
  }

  process.kill(record.pid, "SIGTERM");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    try {
      process.kill(record.pid, 0);
    } catch (error) {
      if (error?.code === "ESRCH") {
        await removePidRecord(stateDir, record.pid);
        return { status: "stopped" };
      }
      throw error;
    }
    await sleep(100);
  }
  throw new Error(`CreVid process ${record.pid} did not stop. Close it in your operating system's task manager.`);
}

function powerShellEncoded(script) {
  return Buffer.from(script, "utf16le").toString("base64");
}

export function showDesktopError(message, {
  platform = process.platform,
  spawnProcess = spawn,
  env = process.env,
} = {}) {
  let command;
  let args;
  if (platform === "win32") {
    command = "powershell.exe";
    args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", powerShellEncoded("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show($env:CREVID_ERROR_MESSAGE, 'CreVid Studio', 'OK', 'Error')")];
  } else if (platform === "darwin") {
    command = "osascript";
    args = ["-e", "display dialog (system attribute \"CREVID_ERROR_MESSAGE\") buttons {\"OK\"} default button \"OK\" with icon stop"];
  } else if (platform === "linux") {
    command = "zenity";
    args = ["--error", "--title=CreVid Studio", `--text=${message}`];
  } else {
    return;
  }
  try {
    const child = spawnProcess(command, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: { ...env, CREVID_ERROR_MESSAGE: message },
    });
    child.on("error", () => {});
    child.unref();
  } catch {}
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--stop")) {
    throw new Error("Usage: node scripts/desktop-launcher.mjs [--stop]");
  }
  const stateDir = process.env.CREVID_DESKTOP_STATE_DIR
    ? path.resolve(process.env.CREVID_DESKTOP_STATE_DIR)
    : defaultStateDirectory;
  if (args[0] === "--stop") {
    const result = await stopDesktopServer({ stateDir });
    console.log(result.status === "stopped" ? "CreVid Studio stopped." : "No shortcut-started CreVid Studio server is running.");
    return;
  }
  const result = await startDesktopServer({ stateDir });
  console.log(`${result.status === "started" ? "CreVid Studio started" : "CreVid Studio is already running"}: ${result.url}`);
  console.log(`Server log: ${path.join(stateDir, "server.log")}`);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    const message = errorMessage(error);
    console.error(message);
    showDesktopError(message);
    process.exitCode = 1;
  });
}
