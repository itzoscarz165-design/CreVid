export type ProviderAuthStyle = "bearer" | "api-key";
export type ProviderTokenField = "max_tokens" | "max_completion_tokens";

export interface ProviderPreset {
  id: string;
  name: string;
  baseURL: string;
  baseURLPlaceholder: string;
  model: string;
  modelPlaceholder: string;
  docsURL: string;
  keyURL: string;
  authStyle: ProviderAuthStyle;
  tokenField: ProviderTokenField;
  note: string;
  status?: "beta" | "preview" | "legacy";
}

export interface ProviderDraft {
  provider: string;
  baseURL: string;
  model: string;
  apiKey?: string;
  authStyle: ProviderAuthStyle;
  tokenField: ProviderTokenField;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "openai",
    name: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    baseURLPlaceholder: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    modelPlaceholder: "Model available to your key",
    docsURL: "https://platform.openai.com/docs/guides/structured-outputs",
    keyURL: "https://platform.openai.com/api-keys",
    authStyle: "bearer",
    tokenField: "max_completion_tokens",
    note: "Chat Completions with JSON mode. Parameter support varies by model, especially for reasoning models.",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    baseURLPlaceholder: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
    modelPlaceholder: "author/model-slug",
    docsURL: "https://openrouter.ai/docs/guides/features/compatibility",
    keyURL: "https://openrouter.ai/settings/keys",
    authStyle: "bearer",
    tokenField: "max_tokens",
    note: "OpenAI-compatible gateway for many models, including Claude. JSON support depends on the model and routing endpoint.",
  },
  {
    id: "groq",
    name: "Groq",
    baseURL: "https://api.groq.com/openai/v1",
    baseURLPlaceholder: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    modelPlaceholder: "Model available in GroqCloud",
    docsURL: "https://console.groq.com/docs/api-reference",
    keyURL: "https://console.groq.com/keys",
    authStyle: "bearer",
    tokenField: "max_completion_tokens",
    note: "OpenAI-compatible Chat Completions with JSON mode on supported models. Uses max_completion_tokens.",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    baseURL: "https://api.deepseek.com",
    baseURLPlaceholder: "https://api.deepseek.com",
    model: "deepseek-flash",
    modelPlaceholder: "Model available to your key",
    docsURL: "https://api-docs.deepseek.com/guides/json_mode/",
    keyURL: "https://platform.deepseek.com/api_keys",
    authStyle: "bearer",
    tokenField: "max_tokens",
    note: "OpenAI-compatible Chat Completions with JSON Output. Choose a model available to your account.",
  },
  {
    id: "mistral",
    name: "Mistral AI",
    baseURL: "https://api.mistral.ai/openai/v1",
    baseURLPlaceholder: "https://api.mistral.ai/openai/v1",
    model: "mistral-small-latest",
    modelPlaceholder: "Model available to your key",
    docsURL: "https://docs.mistral.ai/inference/conversations/chat-completion",
    keyURL: "https://console.mistral.ai/api-keys",
    authStyle: "bearer",
    tokenField: "max_tokens",
    note: "Uses Mistral’s OpenAI-compatible endpoint, which is separate from its native /v1 endpoint.",
    status: "preview",
  },
  {
    id: "gemini",
    name: "Gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    baseURLPlaceholder: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-helium",
    modelPlaceholder: "Model available to your key",
    docsURL: "https://ai.google.dev/gemini-api/docs/openai",
    keyURL: "https://aistudio.google.com/apikey",
    authStyle: "bearer",
    tokenField: "max_tokens",
    note: "Uses Gemini’s OpenAI compatibility layer and structured output support. The compatibility layer is beta; edit the model as needed.",
    status: "beta",
  },
  {
    id: "ollama",
    name: "Ollama (local)",
    baseURL: "http://127.0.0.1:11434/v1",
    baseURLPlaceholder: "http://127.0.0.1:11434/v1",
    model: "gpt-oss:20b",
    modelPlaceholder: "A model installed with ollama pull",
    docsURL: "https://docs.ollama.com/api/openai-compatibility",
    keyURL: "https://ollama.com/settings/keys",
    authStyle: "bearer",
    tokenField: "max_tokens",
    note: "For a local Ollama server, no key is required and the model must already be pulled. Cloud endpoints require a key.",
  },
  {
    id: "azure",
    name: "Azure OpenAI",
    baseURL: "",
    baseURLPlaceholder: "https://YOUR-RESOURCE.openai.azure.com/openai/v1",
    model: "",
    modelPlaceholder: "Your model deployment name",
    docsURL: "https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/json-mode",
    keyURL: "https://portal.azure.com/",
    authStyle: "api-key",
    tokenField: "max_completion_tokens",
    note: "Uses the v1 /openai/v1 endpoint, api-key authentication, and your deployment name as the model.",
  },
  {
    id: "custom",
    name: "Custom OpenAI-compatible",
    baseURL: "",
    baseURLPlaceholder: "https://provider.example/v1",
    model: "",
    modelPlaceholder: "Exact model identifier",
    docsURL: "https://platform.openai.com/docs/api-reference/chat/create",
    keyURL: "",
    authStyle: "bearer",
    tokenField: "max_tokens",
    note: "For gateways and self-hosted servers that support Chat Completions, JSON mode, and text content.",
  },
];

export function getProviderPreset(id: string): ProviderPreset {
  return PROVIDER_PRESETS.find((preset) => preset.id === id) || PROVIDER_PRESETS[PROVIDER_PRESETS.length - 1];
}

export function normalizeBaseURL(value: string): string {
  return value
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
}

export function isLoopbackBaseURL(value: string): boolean {
  try {
    const hostname = new URL(normalizeBaseURL(value)).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
  } catch {
    return false;
  }
}
