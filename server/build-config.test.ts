import assert from "node:assert/strict";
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
