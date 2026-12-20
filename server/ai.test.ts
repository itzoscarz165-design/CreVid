import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { Server } from "node:http";
import test from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import { generateLiveScene } from "./ai.ts";

interface MockAI {
  server: Server;
  baseURL: string;
  requests: { authorization?: string; body: { model?: string; response_format?: unknown; messages?: unknown[] } }[];
  responses: string[];
}

async function mockAI(responses: string[]): Promise<MockAI> {
  const mock: MockAI = { server: createServer(), baseURL: "", requests: [], responses };
  mock.server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      mock.requests.push({
        authorization: request.headers.authorization,
        body: JSON.parse(body) as MockAI["requests"][number]["body"],
      });
      const content = mock.responses[Math.min(mock.requests.length - 1, mock.responses.length - 1)];
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise<void>((resolve) => mock.server.listen(0, "127.0.0.1", resolve));
  const address = mock.server.address();
  assert.ok(address && typeof address === "object");
  mock.baseURL = `http://127.0.0.1:${address.port}`;
  return mock;
}

async function closeMock(mock: MockAI) {
  await new Promise<void>((resolve, reject) => mock.server.close((error) => error ? reject(error) : resolve()));
}

function configure(mock: MockAI) {
  process.env.OPENAI_API_KEY = "test-server-key";
  process.env.OPENAI_BASE_URL = mock.baseURL;
  process.env.OPENAI_MODEL = "test-model";
}

function restoreEnvironment() {
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_BASE_URL;
  delete process.env.OPENAI_MODEL;
}

test("live AI uses the server key and returns a validated scene", async () => {
  const scene = createDemoScene("A live product launch");
  const mock = await mockAI([JSON.stringify({ reply: "Your live scene passed every quality gate.", scene })]);
  configure(mock);
  try {
    const result = await generateLiveScene("Create a live product launch", []);
    assert.equal(result.scene.title, scene.title);
    assert.equal(result.quality.status, "passed");
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.requests[0].authorization, "Bearer test-server-key");
    assert.equal(mock.requests[0].body.model, "test-model");
    assert.deepEqual(mock.requests[0].body.response_format, { type: "json_object" });
  } finally {
    restoreEnvironment();
    await closeMock(mock);
  }
});

test("live AI repairs invalid JSON once and revalidates the result", async () => {
  const scene = createDemoScene("A repaired product launch");
  const mock = await mockAI([
    JSON.stringify({ reply: "Invalid", scene: { title: "incomplete" } }),
    JSON.stringify({ reply: "The repaired scene passed every quality gate.", scene }),
  ]);
  configure(mock);
  try {
    const result = await generateLiveScene("Create a repaired product launch", []);
    assert.equal(result.scene.title, scene.title);
    assert.equal(result.quality.status, "passed");
    assert.equal(mock.requests.length, 2);
    const repairMessages = mock.requests[1].body.messages || [];
    assert.ok(JSON.stringify(repairMessages).includes("failed CreVid validation"));
  } finally {
    restoreEnvironment();
    await closeMock(mock);
  }
});
