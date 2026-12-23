import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import { reviewScene } from "../shared/quality.ts";
import { upsertProject } from "../src/lib/projects.ts";
import type { Project } from "../src/types.ts";

function project(id: string, title: string): Project {
  const scene = createDemoScene(title);
  return {
    id,
    title: scene.title,
    prompt: title,
    scene,
    quality: reviewScene(scene),
    messages: [],
    mode: "demo",
    updatedAt: new Date().toISOString(),
  };
}

test("continuing a chat replaces its project without duplicating or mutating the input", () => {
  const original = project("alpha", "Alpha workspace");
  const other = project("beta", "Beta workspace");
  const projects = [other, original];
  const updatedScene = createDemoScene("Alpha workspace continued");
  const updated: Project = {
    ...original,
    title: updatedScene.title,
    scene: updatedScene,
    quality: reviewScene(updatedScene),
    updatedAt: new Date().toISOString(),
  };

  const result = upsertProject(projects, updated);
  assert.deepEqual(result.map((item) => item.id), ["alpha", "beta"]);
  assert.equal(result[0], updated);
  assert.deepEqual(projects.map((item) => item.id), ["beta", "alpha"]);
});

test("a new chat is added first and the eight-workspace limit is enforced", () => {
  const projects = Array.from({ length: 8 }, (_, index) => project(`project-${index}`, `Scene ${index}`));
  const result = upsertProject(projects, project("new-chat", "New chat"));

  assert.equal(result.length, 8);
  assert.equal(result[0].id, "new-chat");
  assert.equal(result.some((item) => item.id === "project-7"), false);
  assert.equal(new Set(result.map((item) => item.id)).size, 8);
});
