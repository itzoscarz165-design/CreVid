import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { Server } from "node:http";
import test from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import { enhanceMotionPrompt, MAX_PROMPT_LENGTH, PROMPT_DIRECTION_HEADER } from "../shared/prompt.ts";
import { generateLiveScene, LiveAIError, testProviderConnection } from "./ai.ts";
import type { ProviderConfig } from "./provider.ts";

interface MockAI {
  server: Server;
  baseURL: string;
  requests: {
    url?: string;
    authorization?: string;
    apiKey?: string;
    xGoogApiKey?: string;
    body: {
      model?: string;
      response_format?: unknown;
      messages?: unknown[];
      max_tokens?: number;
      max_completion_tokens?: number;
      temperature?: number;
      reasoning_effort?: string;
      contents?: { role: string; parts: { text: string }[] }[];
      systemInstruction?: { parts: { text: string }[] };
      generationConfig?: Record<string, unknown>;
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
        url: request.url,
        authorization: request.headers.authorization,
        apiKey: request.headers["api-key"] as string | undefined,
        xGoogApiKey: request.headers["x-goog-api-key"] as string | undefined,
        body: JSON.parse(body) as MockAI["requests"][number]["body"],
      });
      const content = mock.responses[Math.min(mock.requests.length - 1, mock.responses.length - 1)];
      response.writeHead(200, { "Content-Type": "application/json" });
      const envelope = request.url?.includes(":generateContent")
        ? { candidates: [{ content: { parts: [{ text: content }] } }] }
        : { choices: [{ message: { content } }] };
      response.end(JSON.stringify(envelope));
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
  delete process.env.OPENAI_PROVIDER;
  delete process.env.OPENAI_API_STYLE;
  delete process.env.OPENAI_AUTH_STYLE;
  delete process.env.OPENAI_TOKEN_FIELD;
  delete process.env.OPENAI_RESPONSE_FORMAT;
  delete process.env.OPENAI_TEMPERATURE_MODE;
  delete process.env.OPENAI_REASONING_EFFORT;
}

function directConfig(mock: MockAI, overrides: Partial<ProviderConfig> = {}): ProviderConfig {
  return {
    provider: "custom",
    providerName: "Test provider",
    baseURL: mock.baseURL,
    model: "test-model",
    apiKey: "test-server-key",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    source: "local",
    ...overrides,
  };
}

test("live AI uses the server key and returns a validated scene", async () => {
  const scene = createDemoScene("A live product launch");
  const mock = await mockAI([JSON.stringify({ reply: "Your live scene passed every quality gate.", scene })]);
  configure(mock);
  try {
    const result = await generateLiveScene("Create a live product launch", [
      { role: "user", content: "Make a playful prior product scene" },
      { role: "assistant", content: "The prior scene is ready." },
      { role: "user", content: enhanceMotionPrompt("Create an already directed scene") },
    ]);
    assert.equal(result.scene.title, scene.title);
    assert.equal(result.quality.status, "passed");
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.requests[0].authorization, "Bearer test-server-key");
    assert.equal(mock.requests[0].body.model, "test-model");
    assert.deepEqual(mock.requests[0].body.response_format, { type: "json_object" });
    const sentMessages = JSON.stringify(mock.requests[0].body.messages);
    assert.match(sentMessages, /CreVid motion direction/);
    assert.match(sentMessages, /visible entrance, one clear main action, secondary follow-through/);
    assert.match(sentMessages, /plan each beat as a tiny shot/);
    const messages = mock.requests[0].body.messages as { role: string; content: string }[];
    const priorUser = messages.find((item) => item.content.includes("Make a playful prior product scene"));
    assert.match(priorUser?.content ?? "", new RegExp(`${PROMPT_DIRECTION_HEADER}:`));
    const priorAssistant = messages.find((item) => item.content === "The prior scene is ready.");
    assert.ok(priorAssistant, "assistant history should be preserved");
    assert.doesNotMatch(priorAssistant.content, new RegExp(PROMPT_DIRECTION_HEADER));
    const directedHistory = messages.find((item) => item.content.includes("Create an already directed scene"));
    assert.equal(directedHistory?.content.split(`${PROMPT_DIRECTION_HEADER}:`).length, 2, "history enhancement must be idempotent");
  } finally {
    restoreEnvironment();
    await closeMock(mock);
  }
});

test("live AI does not claim direction was appended to an unchanged near-limit prompt", async () => {
  const prompt = "x".repeat(MAX_PROMPT_LENGTH);
  assert.equal(enhanceMotionPrompt(prompt), prompt);
  const scene = createDemoScene("A full-length prompt");
  const mock = await mockAI([JSON.stringify({ reply: "Your scene passed every quality gate.", scene })]);
  try {
    await generateLiveScene(prompt, [], directConfig(mock));
    const messages = mock.requests[0].body.messages as { role: string; content: string }[];
    const current = messages[messages.length - 1];
    assert.equal(current.role, "user");
    assert.ok(current.content.endsWith(prompt), "the author's full prompt must be preserved");
    assert.doesNotMatch(current.content, /appended CreVid motion direction/);
    assert.match(current.content, /preserve every explicit constraint/);
  } finally {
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

test("custom OpenAI compatibility can omit enforcement and sampling fields and set reasoning effort", async () => {
  const mock = await mockAI([JSON.stringify({ ok: true })]);
  try {
    await testProviderConnection(directConfig(mock, {
      responseFormat: "prompt-only",
      temperatureMode: "omit",
      reasoningEffort: "low",
    }));
    assert.equal(mock.requests[0].body.response_format, undefined);
    assert.equal(mock.requests[0].body.temperature, undefined);
    assert.equal(mock.requests[0].body.reasoning_effort, "low");
    assert.equal(mock.requests[0].body.max_tokens, 128);
  } finally {
    await closeMock(mock);
  }
});

test("native Gemini GenerateContent maps roles, header auth, JSON configuration, and candidates", async () => {
  const scene = createDemoScene("A native Gemini product launch");
  const content = JSON.stringify({ reply: "Your Gemini scene passed every quality gate.", scene });
  const mock = await mockAI([content]);
  try {
    const result = await generateLiveScene("Create a native Gemini product launch", [
      { role: "user", content: "Make a prior product scene" },
      { role: "assistant", content: "The prior scene is ready." },
    ], directConfig(mock, {
      provider: "gemini-native",
      providerName: "Gemini GenerateContent",
      apiStyle: "gemini-generate",
      authStyle: "x-goog-api-key",
      model: "gemini-test",
    }));
    assert.equal(result.quality.status, "passed");
    assert.equal(mock.requests[0].url, "/models/gemini-test:generateContent");
    assert.equal(mock.requests[0].xGoogApiKey, "test-server-key");
    assert.equal(mock.requests[0].authorization, undefined);
    assert.equal(mock.requests[0].body.model, undefined);
    assert.equal(mock.requests[0].body.messages, undefined);
    assert.equal(mock.requests[0].body.response_format, undefined);
    assert.deepEqual(mock.requests[0].body.contents?.map((item) => item.role), ["user", "model", "user"]);
    assert.match(mock.requests[0].body.systemInstruction?.parts[0]?.text || "", /CreVid Motion AI/);
    assert.equal(mock.requests[0].body.generationConfig?.maxOutputTokens, 3200);
    assert.equal(mock.requests[0].body.generationConfig?.responseMimeType, "application/json");
    assert.equal(mock.requests[0].body.generationConfig?.temperature, 0.4);
  } finally {
    await closeMock(mock);
  }
});

test("native Gemini prompt-only mode omits enforcement and rejects OpenAI reasoning fields", async () => {
  const mock = await mockAI([JSON.stringify({ ok: true })]);
  try {
    const config = directConfig(mock, {
      apiStyle: "gemini-generate",
      authStyle: "x-goog-api-key",
      responseFormat: "prompt-only",
      temperatureMode: "omit",
    });
    await testProviderConnection(config);
    assert.equal(mock.requests[0].body.generationConfig?.maxOutputTokens, 128);
    assert.equal(mock.requests[0].body.generationConfig?.responseMimeType, undefined);
    assert.equal(mock.requests[0].body.generationConfig?.temperature, undefined);
    await assert.rejects(
      () => testProviderConnection({ ...config, reasoningEffort: "low" }),
      /Provider default/,
    );
    assert.equal(mock.requests.length, 1, "invalid compatibility must not send a provider request");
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
