import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  assertDesktopReady,
  installDesktopLauncher,
  linuxDesktopEntry,
  macOsInfoPlist,
  quoteDesktopExecArg,
  resolveDesktopDirectory,
  windowsShortcutScript,
} from "./create-desktop-launcher.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function temporaryDirectory(t, prefix) {
  const directory = await mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test("desktop entries quote paths and never request a terminal", () => {
  const entry = linuxDesktopEntry({
    name: "CreVid Studio",
    comment: "Start locally",
    root: "/tmp/CreVid $HOME",
    nodePath: "/opt/Node JS/bin/node",
    runtimeScript: "/tmp/CreVid $HOME/scripts/desktop-launcher.mjs",
    iconPath: "/tmp/CreVid Icons/crevid.png",
  });
  assert.match(entry, /^Name=CreVid Studio$/m);
  assert.match(entry, /^Terminal=false$/m);
  assert.match(entry, /^StartupNotify=false$/m);
  assert.ok(entry.includes('Exec="/opt/Node JS/bin/node" "--import" "tsx"'));
  assert.ok(entry.includes('CreVid \\$HOME/scripts/desktop-launcher.mjs'));
  assert.equal(quoteDesktopExecArg("plain"), '"plain"');
  assert.equal(quoteDesktopExecArg("a$b"), '"a\\$b"');
});

test("Linux installation creates executable start/stop entries and installs the icon", async (t) => {
  const temporary = await temporaryDirectory(t, "crevid-linux-launcher-");
  const desktopDir = path.join(temporary, "Desktop With Spaces");
  const supportDir = path.join(temporary, "support");
  const result = await installDesktopLauncher({
    root: projectRoot,
    platform: "linux",
    env: {},
    nodePath: "/opt/Node 22/bin/node",
    desktopDir,
    supportDir,
  });
  assert.equal(result.shortcuts.length, 2);
  assert.ok(result.shortcuts[0].endsWith("CreVid Studio.desktop"));
  assert.ok(result.shortcuts[1].endsWith("Stop CreVid Studio.desktop"));
  const start = await readFile(result.shortcuts[0], "utf8");
  const stop = await readFile(result.shortcuts[1], "utf8");
  assert.ok(start.includes('"/opt/Node 22/bin/node"'));
  assert.ok(start.includes("Terminal=false"));
  assert.ok(!start.includes('"--stop"'));
  assert.ok(stop.includes('"--stop"'));
  assert.ok(start.includes(path.join(supportDir, "crevid-studio.png")));
  assert.ok((await stat(result.shortcuts[0])).mode & 0o111);
  assert.deepEqual(
    await readFile(path.join(supportDir, "crevid-studio.png")),
    await readFile(path.join(projectRoot, "public", "assets", "crevid-desktop.png")),
  );
});

test("macOS installation creates local app bundles with executables, plists, and ICNS artwork", async (t) => {
  const temporary = await temporaryDirectory(t, "crevid-macos-launcher-");
  const desktopDir = path.join(temporary, "Desktop");
  const result = await installDesktopLauncher({
    root: projectRoot,
    platform: "darwin",
    env: {},
    nodePath: "/opt/Node 22/bin/node",
    desktopDir,
    supportDir: path.join(temporary, "support"),
  });
  assert.equal(result.shortcuts.length, 2);
  for (const [index, appPath] of result.shortcuts.entries()) {
    const stop = index === 1;
    const plist = await readFile(path.join(appPath, "Contents", "Info.plist"), "utf8");
    assert.ok(plist.includes("<key>CFBundlePackageType</key><string>APPL</string>"));
    assert.ok(plist.includes(stop ? "studio.crevid.desktop.stop" : "studio.crevid.desktop"));
    const executablePath = path.join(appPath, "Contents", "MacOS", "CreVid");
    const executable = await readFile(executablePath, "utf8");
    assert.ok(executable.startsWith("#!/bin/sh\n"));
    assert.ok(executable.includes("'/opt/Node 22/bin/node' --import tsx"));
    assert.equal(executable.includes(" --stop \"$@\""), stop);
    assert.ok((await stat(executablePath)).mode & 0o111);
    const icon = await readFile(path.join(appPath, "Contents", "Resources", "crevid.icns"));
    assert.equal(icon.toString("ascii", 0, 4), "icns");
    assert.equal(icon.readUInt32BE(4), icon.length);
  }
  const escaped = macOsInfoPlist("CreVid & <Studio>", "studio.crevid.test");
  assert.ok(escaped.includes("CreVid &amp; &lt;Studio&gt;"));
});

test("Windows installation uses encoded PowerShell and passes paths through environment variables", async (t) => {
  const temporary = await temporaryDirectory(t, "crevid-windows-launcher-");
  const calls = [];
  const execFileImpl = (file, args, options, callback) => {
    calls.push({ file, args, options });
    callback(null, "", "");
  };
  const nodePath = "C:\\Node 22\\node.exe";
  const result = await installDesktopLauncher({
    root: projectRoot,
    platform: "win32",
    env: {},
    nodePath,
    desktopDir: path.join(temporary, "Desktop"),
    supportDir: path.join(temporary, "support"),
    execFileImpl,
  });
  assert.equal(result.shortcuts.length, 2);
  assert.equal(calls.length, 2);
  for (const [index, call] of calls.entries()) {
    assert.equal(call.file, "powershell.exe");
    assert.ok(call.args.includes("-EncodedCommand"));
    assert.ok(call.args.includes("-NonInteractive"));
    const encoded = call.args[call.args.indexOf("-EncodedCommand") + 1];
    const script = Buffer.from(encoded, "base64").toString("utf16le");
    assert.equal(script, windowsShortcutScript);
    assert.ok(!script.includes(projectRoot));
    assert.ok(!script.includes(nodePath));
    assert.equal(call.options.env.CREVID_NODE_PATH, nodePath);
    assert.equal(call.options.env.CREVID_SHORTCUT_PATH, result.shortcuts[index]);
    assert.equal(call.options.env.CREVID_PROJECT_ROOT, projectRoot);
    assert.equal(call.options.env.CREVID_SHORTCUT_ARGUMENTS.endsWith(" --stop"), index === 1);
    assert.ok(call.options.env.CREVID_ICON_LOCATION.endsWith(",0"));
  }
});

test("Windows desktop discovery trims the PowerShell result", async () => {
  const directory = await resolveDesktopDirectory({
    platform: "win32",
    env: {},
    execFileImpl: (_file, _args, _options, callback) => callback(null, "  C:\\Users\\Test\\Desktop\n", ""),
  });
  assert.equal(directory, "C:\\Users\\Test\\Desktop");
});

test("setup validation explains missing dependencies and missing production builds", async (t) => {
  const root = await temporaryDirectory(t, "crevid-launcher-ready-");
  await assert.rejects(assertDesktopReady(root), /Run npm ci once/);
  await mkdir(path.join(root, "node_modules", "tsx"), { recursive: true });
  await writeFile(path.join(root, "node_modules", "tsx", "package.json"), "{}");
  await assert.rejects(assertDesktopReady(root), /production build is missing/);
  await mkdir(path.join(root, "dist"), { recursive: true });
  await writeFile(path.join(root, "dist", "index.html"), "<!doctype html>");
  await assert.doesNotReject(assertDesktopReady(root));
});

test("desktop icon derivatives have valid PNG, ICO, and ICNS signatures", async () => {
  const png = await readFile(path.join(projectRoot, "public", "assets", "crevid-desktop.png"));
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 512);
  assert.equal(png.readUInt32BE(20), 512);
  const ico = await readFile(path.join(projectRoot, "public", "assets", "crevid-desktop.ico"));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(ico.readUInt16LE(4) >= 4);
  const icns = await readFile(path.join(projectRoot, "public", "assets", "crevid-desktop.icns"));
  assert.equal(icns.toString("ascii", 0, 4), "icns");
  assert.equal(icns.readUInt32BE(4), icns.length);
});
