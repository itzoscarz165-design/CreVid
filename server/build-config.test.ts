import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import config from "../vite.config.ts";

const viteConfig = config as {
  build?: {
    rollupOptions?: {
      output?: {
        chunkFileNames?: string | ((chunk: { name: string }) => string);
      };
    };
  };
};

test("production lazy chunks never use hidden or path-like filenames", () => {
  const output = viteConfig.build?.rollupOptions?.output;
  assert.ok(output, "Rollup output configuration must exist");
  const namer = output.chunkFileNames;
  assert.equal(typeof namer, "function");
  if (typeof namer !== "function") return;

  const cases = new Map([
    [".dist", "dist"],
    ["../.hidden", "hidden"],
    ["package/chunk.name", "package-chunk-name"],
    ["___", "chunk"],
    ["mp4-muxer", "mp4-muxer"],
  ]);
  for (const [input, expected] of cases) {
    const fileName = namer({ name: input });
    assert.equal(fileName, `assets/${expected}-[hash].js`);
    assert.ok(!fileName.split("/").pop()?.startsWith("."));
    assert.ok(!fileName.includes(".."));
  }
});

test("the production launcher is cross-platform and the package declares its MIT license", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as {
    license?: string;
    scripts?: { start?: string; desktop?: string; "desktop:start"?: string; "desktop:stop"?: string };
  };
  assert.equal(packageJson.license, "MIT");
  assert.equal(packageJson.scripts?.start, "node --import tsx scripts/start-production.mjs");
  assert.equal(packageJson.scripts?.desktop, "npm run build && node scripts/create-desktop-launcher.mjs");
  assert.equal(packageJson.scripts?.["desktop:start"], "node scripts/desktop-launcher.mjs");
  assert.equal(packageJson.scripts?.["desktop:stop"], "node scripts/desktop-launcher.mjs --stop");
  assert.doesNotMatch(packageJson.scripts?.start || "", /NODE_ENV=/);
  const launcher = await readFile(new URL("../scripts/start-production.mjs", import.meta.url), "utf8");
  assert.match(launcher, /process\.env\.NODE_ENV = "production"/);
  assert.match(launcher, /import\("\.\.\/server\/index\.ts"\)/);
});
