import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { Server } from "node:http";
import test from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import { generateLiveScene, LiveAIError, testProviderConnection } from "./ai.ts";
import type { ProviderConfig } from "./provider.ts";

interface MockAI {
  server: Server;
  baseURL: string;
  requests: {
    authorization?: string;
    apiKey?: string;
    body: {
      model?: string;
      response_format?: unknown;
      messages?: unknown[];
      max_tokens?: number;
      max_completion_tokens?: number;
    };
  }[];
  responses: unknown[];
}

async function mockAI(responses: unknown[]): Promise<MockAI> {
  const mock: MockAI = { server: createServer(), baseURL: "", requests: [], responses };
  mock.server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      mock.requests.push({
        authorization: request.headers.authorization,
        apiKey: request.headers["api-key"] as string | undefined,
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
  delete process.env.OPENAI_AUTH_STYLE;
  delete process.env.OPENAI_TOKEN_FIELD;
}

function directConfig(mock: MockAI, overrides: Partial<ProviderConfig> = {}): ProviderConfig {
  return {
    provider: "custom",
    providerName: "Test provider",
    baseURL: mock.baseURL,
    model: "test-model",
    apiKey: "test-server-key",
    authStyle: "bearer",
    tokenField: "max_tokens",
    source: "local",
    ...overrides,
  };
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

test("provider connection tests verify JSON mode and provider-specific token fields", async () => {
  const mock = await mockAI([JSON.stringify({ ok: true })]);
  try {
    const result = await testProviderConnection(directConfig(mock, {
      provider: "groq",
      providerName: "Groq",
      tokenField: "max_completion_tokens",
    }));
    assert.equal(result.provider, "Groq");
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.requests[0].body.max_completion_tokens, 128);
    assert.equal(mock.requests[0].body.max_tokens, undefined);
    assert.deepEqual(mock.requests[0].body.response_format, { type: "json_object" });
  } finally {
    await closeMock(mock);
  }
});

test("API-key authentication and text-part response content are supported", async () => {
  const scene = createDemoScene("An Azure product launch");
  const content = JSON.stringify({ reply: "Your Azure scene passed every quality gate.", scene });
  const mock = await mockAI([[{ type: "text", text: content }]]);
  try {
    const result = await generateLiveScene("Create an Azure product launch", [], directConfig(mock, {
      provider: "azure",
      providerName: "Azure OpenAI",
      authStyle: "api-key",
      tokenField: "max_completion_tokens",
    }));
    assert.equal(result.scene.title, scene.title);
    assert.equal(mock.requests[0].apiKey, "test-server-key");
    assert.equal(mock.requests[0].authorization, undefined);
    assert.equal(mock.requests[0].body.max_completion_tokens, 3200);
  } finally {
    await closeMock(mock);
  }
});

test("connection tests reject a response that does not confirm JSON mode", async () => {
  const mock = await mockAI([JSON.stringify({ ok: false })]);
  try {
    await assert.rejects(
      () => testProviderConnection(directConfig(mock)),
      (error: unknown) => error instanceof LiveAIError && /expected JSON/.test(error.message),
    );
  } finally {
    await closeMock(mock);
  }
});

test("provider errors redact the API key", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(401, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "Rejected test-server-key" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const mock = { baseURL: `http://127.0.0.1:${address.port}` } as MockAI;
  try {
    await assert.rejects(
      () => testProviderConnection(directConfig(mock)),
      (error: unknown) => {
        assert.ok(error instanceof LiveAIError);
        assert.equal(error.message.includes("test-server-key"), false);
        assert.match(error.message, /\[redacted\]/);
        return true;
      },
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
