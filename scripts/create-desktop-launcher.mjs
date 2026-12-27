import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
export const defaultRoot = path.resolve(scriptDirectory, "..");

function execFileAsync(file, args, options, execFileImpl) {
  return new Promise((resolve, reject) => {
    execFileImpl(file, args, options, (error, stdout, stderr) => {
      if (error) {
        error.message += stderr ? `\n${String(stderr).trim()}` : "";
        reject(error);
      } else {
        resolve(String(stdout || "").trim());
      }
    });
  });
}

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function assertDesktopReady(root = defaultRoot) {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 22) throw new Error(`CreVid desktop shortcuts require Node.js 22 or newer; found ${process.versions.node}`);
  if (!(await pathExists(path.join(root, "node_modules", "tsx", "package.json")))) {
    throw new Error("Dependencies are missing. Run npm ci once, then run npm run desktop again.");
  }
  if (!(await pathExists(path.join(root, "dist", "index.html")))) {
    throw new Error("The production build is missing. Run npm run build or npm run desktop once, then try again.");
  }
}

export function quoteDesktopExecArg(value) {
  return `"${String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("`", "\\`")
    .replaceAll("$", "\\$")}"`;
}

export function desktopValue(value) {
  return String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r")
    .replaceAll("\t", "\\t");
}

export function linuxDesktopEntry({
  name,
  comment,
  root,
  nodePath,
  runtimeScript,
  iconPath,
  stop = false,
}) {
  const args = [nodePath, "--import", "tsx", runtimeScript, ...(stop ? ["--stop"] : [])];
  return [
    "[Desktop Entry]",
    "Version=1.0",
    "Type=Application",
    `Name=${desktopValue(name)}`,
    `Comment=${desktopValue(comment)}`,
    `Exec=${args.map(quoteDesktopExecArg).join(" ")}`,
    `Path=${desktopValue(root)}`,
    `Icon=${desktopValue(iconPath)}`,
    "Terminal=false",
    "StartupNotify=false",
    "Categories=Graphics;AudioVideo;",
    "Keywords=CreVid;video;animation;motion;",
    "",
  ].join("\n");
}

export function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}

export function xmlEscape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function macOsInfoPlist(name, identifier) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>${xmlEscape(name)}</string>
  <key>CFBundleDisplayName</key><string>${xmlEscape(name)}</string>
  <key>CFBundleIdentifier</key><string>${xmlEscape(identifier)}</string>
  <key>CFBundleExecutable</key><string>CreVid</string>
  <key>CFBundleIconFile</key><string>crevid.icns</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`;
}

export function macOsExecutable({ root, nodePath, runtimeScript, stop = false }) {
  return `#!/bin/sh
cd ${shellQuote(root)} || exit 1
exec ${shellQuote(nodePath)} --import tsx ${shellQuote(runtimeScript)} ${stop ? "--stop " : ""}"$@"
`;
}

export const windowsShortcutScript = `$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($env:CREVID_SHORTCUT_PATH)
$link.TargetPath = $env:CREVID_NODE_PATH
$link.Arguments = $env:CREVID_SHORTCUT_ARGUMENTS
$link.WorkingDirectory = $env:CREVID_PROJECT_ROOT
$link.IconLocation = $env:CREVID_ICON_LOCATION
$link.Description = $env:CREVID_SHORTCUT_DESCRIPTION
$link.WindowStyle = 7
$link.Save()`;

function powerShellEncoded(script) {
  return Buffer.from(script, "utf16le").toString("base64");
}

async function runPowerShell(script, { env = process.env, execFileImpl = execFile, variables = {} } = {}) {
  return execFileAsync("powershell.exe", [
    "-NoLogo",
    "-NoProfile",
    "-NonInteractive",
    "-EncodedCommand",
    powerShellEncoded(script),
  ], {
    env: { ...env, ...variables },
    windowsHide: true,
  }, execFileImpl);
}

async function createWindowsShortcut({
  shortcutPath,
  root,
  nodePath,
  runtimeScript,
  iconPath,
  stop,
  env,
  execFileImpl,
}) {
  await runPowerShell(windowsShortcutScript, {
    env,
    execFileImpl,
    variables: {
      CREVID_SHORTCUT_PATH: shortcutPath,
      CREVID_NODE_PATH: nodePath,
      CREVID_SHORTCUT_ARGUMENTS: `--import tsx "${runtimeScript}"${stop ? " --stop" : ""}`,
      CREVID_PROJECT_ROOT: root,
      CREVID_ICON_LOCATION: `${iconPath},0`,
      CREVID_SHORTCUT_DESCRIPTION: stop ? "Stop the CreVid Studio server started by its desktop shortcut" : "Start CreVid Studio locally and open it in your browser",
    },
  });
  return shortcutPath;
}

async function createMacOsApp({
  appPath,
  name,
  identifier,
  root,
  nodePath,
  runtimeScript,
  iconSource,
  stop,
}) {
  const contents = path.join(appPath, "Contents");
  const executableDirectory = path.join(contents, "MacOS");
  const resources = path.join(contents, "Resources");
  await mkdir(executableDirectory, { recursive: true });
  await mkdir(resources, { recursive: true });
  await writeFile(path.join(contents, "Info.plist"), macOsInfoPlist(name, identifier), "utf8");
  const executable = path.join(executableDirectory, "CreVid");
  await writeFile(executable, macOsExecutable({ root, nodePath, runtimeScript, stop }), { mode: 0o755 });
  await chmod(executable, 0o755);
  await copyFile(iconSource, path.join(resources, "crevid.icns"));
  return appPath;
}

export async function resolveDesktopDirectory({
  platform = process.platform,
  env = process.env,
  execFileImpl = execFile,
  explicitDirectory,
} = {}) {
  if (explicitDirectory || env.CREVID_DESKTOP_DIR) return path.resolve(explicitDirectory || env.CREVID_DESKTOP_DIR);
  if (platform === "win32") {
    const directory = await runPowerShell("[Console]::Out.Write([Environment]::GetFolderPath('Desktop'))", { env, execFileImpl });
    if (!directory) throw new Error("Windows did not report a desktop folder");
    return directory;
  }
  if (platform === "linux") {
    try {
      const directory = await execFileAsync("xdg-user-dir", ["DESKTOP"], { env }, execFileImpl);
      if (directory) return directory;
    } catch {
      // Minimal Linux systems may not install xdg-user-dir; ~/Desktop is the fallback.
    }
  }
  return path.join(os.homedir(), "Desktop");
}

function defaultSupportDirectory(platform, env) {
  if (env.CREVID_LAUNCHER_SUPPORT_DIR) return path.resolve(env.CREVID_LAUNCHER_SUPPORT_DIR);
  if (platform === "win32") {
    return path.join(env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "CreVid");
  }
  if (platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "CreVid");
  return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "crevid");
}

export async function installDesktopLauncher({
  root = defaultRoot,
  platform = process.platform,
  env = process.env,
  nodePath = process.execPath,
  desktopDir,
  supportDir,
  execFileImpl = execFile,
} = {}) {
  root = path.resolve(root);
  const runtimeScript = path.join(root, "scripts", "desktop-launcher.mjs");
  const desktopDirectory = await resolveDesktopDirectory({ platform, env, execFileImpl, explicitDirectory: desktopDir });
  const supportDirectory = path.resolve(supportDir || defaultSupportDirectory(platform, env));
  await mkdir(desktopDirectory, { recursive: true });
  await mkdir(supportDirectory, { recursive: true });

  const shortcuts = [];
  if (platform === "linux") {
    const iconPath = path.join(supportDirectory, "crevid-studio.png");
    await copyFile(path.join(root, "public", "assets", "crevid-desktop.png"), iconPath);
    for (const stop of [false, true]) {
      const name = stop ? "Stop CreVid Studio" : "CreVid Studio";
      const destination = path.join(desktopDirectory, `${name}.desktop`);
      await writeFile(destination, linuxDesktopEntry({
        name,
        comment: stop ? "Stop the local CreVid Studio server" : "Start CreVid Studio locally and open it in your browser",
        root,
        nodePath,
        runtimeScript,
        iconPath,
        stop,
      }), { mode: 0o755 });
      await chmod(destination, 0o755);
      shortcuts.push(destination);
    }
  } else if (platform === "darwin") {
    const iconSource = path.join(root, "public", "assets", "crevid-desktop.icns");
    for (const stop of [false, true]) {
      const name = stop ? "Stop CreVid Studio" : "CreVid Studio";
      shortcuts.push(await createMacOsApp({
        appPath: path.join(desktopDirectory, `${name}.app`),
        name,
        identifier: stop ? "studio.crevid.desktop.stop" : "studio.crevid.desktop",
        root,
        nodePath,
        runtimeScript,
        iconSource,
        stop,
      }));
    }
  } else if (platform === "win32") {
    const iconPath = path.join(supportDirectory, "crevid-studio.ico");
    await copyFile(path.join(root, "public", "assets", "crevid-desktop.ico"), iconPath);
    for (const stop of [false, true]) {
      const name = stop ? "Stop CreVid Studio" : "CreVid Studio";
      shortcuts.push(await createWindowsShortcut({
        shortcutPath: path.join(desktopDirectory, `${name}.lnk`),
        root,
        nodePath,
        runtimeScript,
        iconPath,
        stop,
        env,
        execFileImpl,
      }));
    }
  } else {
    throw new Error(`Desktop shortcuts are not supported on ${platform}`);
  }
  return { desktopDir: desktopDirectory, supportDir: supportDirectory, shortcuts };
}

async function main() {
  await assertDesktopReady(defaultRoot);
  const result = await installDesktopLauncher();
  console.log("CreVid desktop icons created:");
  for (const shortcut of result.shortcuts) console.log(`- ${shortcut}`);
  console.log("Double-click CreVid Studio to start and open the app. Use Stop CreVid Studio to stop a shortcut-started server.");
  console.log("No API key is needed for Demo mode or silent export.");
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
