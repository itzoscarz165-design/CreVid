export type ProviderApiStyle = "openai-chat" | "gemini-generate";
export type ProviderAuthStyle = "bearer" | "api-key" | "x-goog-api-key";
export type ProviderTokenField = "max_tokens" | "max_completion_tokens";
export type ProviderResponseFormat = "json_object" | "prompt-only";
export type ProviderTemperatureMode = "default" | "omit";
export type ProviderReasoningEffort = "default" | "none" | "low" | "medium" | "high";
export type ProviderCost = "local" | "free" | "freemium" | "paid" | "varies";

export interface ProviderPreset {
  id: string;
  name: string;
  baseURL: string;
  baseURLPlaceholder: string;
  model: string;
  modelPlaceholder: string;
  modelSuggestions?: string[];
  docsURL: string;
  keyURL: string;
  pricingURL?: string;
  apiStyle: ProviderApiStyle;
  authStyle: ProviderAuthStyle;
  tokenField: ProviderTokenField;
  responseFormat: ProviderResponseFormat;
  temperatureMode: ProviderTemperatureMode;
  reasoningEffort: ProviderReasoningEffort;
  cost: ProviderCost;
  costNote: string;
  note: string;
  status?: "beta" | "preview" | "legacy";
}

export interface ProviderDraft {
  provider: string;
  baseURL: string;
  model: string;
  apiKey?: string;
  apiStyle: ProviderApiStyle;
  authStyle: ProviderAuthStyle;
  tokenField: ProviderTokenField;
  responseFormat: ProviderResponseFormat;
  temperatureMode: ProviderTemperatureMode;
  reasoningEffort: ProviderReasoningEffort;
}

export const PROVIDER_COST_LABELS: Record<ProviderCost, string> = {
  local: "Local · no API fee",
  free: "Free tier available",
  freemium: "Trial / credits",
  paid: "Paid / usage-based",
  varies: "Plan varies",
};

export const DEFAULT_PROVIDER_ID = "gemini-native";
export const AI_PROVIDER_DOCS_CHECKED = "26 December 2026";

// Ordered for people looking for local, free, or trial options first. Custom stays last
// because getProviderPreset uses it as the safe fallback for an unknown saved ID.
export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "ollama",
    name: "Ollama (local)",
    baseURL: "http://127.0.0.1:11434/v1",
    baseURLPlaceholder: "http://127.0.0.1:11434/v1",
    model: "gpt-oss:20b",
    modelPlaceholder: "A model installed with ollama pull",
    docsURL: "https://docs.ollama.com/api/openai-compatibility",
    keyURL: "https://ollama.com/settings/keys",
    pricingURL: "https://ollama.com/pricing",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    cost: "local",
    costNote: "Self-hosted local inference has no provider API fee; your hardware and electricity costs remain. Ollama Cloud has separate terms.",
    note: "For a local Ollama server, no key is required and the model must already be pulled. Cloud endpoints require a key and their own base URL.",
  },
  {
    id: "gemini-native",
    name: "Gemini GenerateContent (native)",
    baseURL: "https://generativelanguage.googleapis.com/v1beta",
    baseURLPlaceholder: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-3.5-flash-lite",
    modelPlaceholder: "Model available to your Google AI Studio project",
    modelSuggestions: ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"],
    docsURL: "https://ai.google.dev/gemini-api/docs/structured-output",
    keyURL: "https://aistudio.google.com/apikey",
    pricingURL: "https://ai.google.dev/gemini-api/docs/billing",
    apiStyle: "gemini-generate",
    authStyle: "x-goog-api-key",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "omit",
    reasoningEffort: "default",
    cost: "free",
    costNote: "Eligible Google AI Studio projects can use select models free of charge. The default Flash-Lite model card lists free input/output; verification, quotas, and model eligibility vary.",
    note: "Direct GenerateContent adapter with systemInstruction, JSON response MIME type, and x-goog-api-key. Google labels GenerateContent legacy but fully supported and recommends Interactions for new projects; this scene adapter currently uses GenerateContent. Temperature is omitted for current Gemini models.",
    status: "legacy",
  },
  {
    id: "openrouter",
    name: "OpenRouter Free Models",
    baseURL: "https://openrouter.ai/api/v1",
    baseURLPlaceholder: "https://openrouter.ai/api/v1",
    model: "openrouter/free",
    modelPlaceholder: "openrouter/free or author/model:free",
    modelSuggestions: ["openrouter/free"],
    docsURL: "https://openrouter.ai/docs/guides/features/compatibility",
    keyURL: "https://openrouter.ai/settings/keys",
    pricingURL: "https://openrouter.ai/docs/guides/routing/routers/free-router",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    cost: "free",
    costNote: "The Free Models Router and :free model variants can be used without inference charge, with lower limits and changing availability. Paid models and credits are optional.",
    note: "openrouter/free randomly selects an available free model that fits the request. For repeatable model choice, browse the current catalog and enter a specific :free variant. JSON support still depends on the routed model.",
  },
  {
    id: "groq",
    name: "GroqCloud",
    baseURL: "https://api.groq.com/openai/v1",
    baseURLPlaceholder: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-120b",
    modelPlaceholder: "Model available in GroqCloud",
    modelSuggestions: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
    docsURL: "https://console.groq.com/docs/structured-outputs",
    keyURL: "https://console.groq.com/keys",
    pricingURL: "https://console.groq.com/docs/rate-limits",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_completion_tokens",
    responseFormat: "json_object",
    temperatureMode: "omit",
    reasoningEffort: "low",
    cost: "free",
    costNote: "Groq documents a Free tier; exact limits vary by account and model, so check your dashboard. Developer plans raise limits and usage beyond free limits can be billed.",
    note: "OpenAI-compatible Chat Completions with JSON output. The default uses low reasoning and provider-default sampling to leave more of the token budget for scene JSON; edit the model or use Custom for different parameter rules.",
  },
  {
    id: "gemini",
    name: "Gemini OpenAI compatibility",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    baseURLPlaceholder: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-3.5-flash-lite",
    modelPlaceholder: "Model available to your key",
    modelSuggestions: ["gemini-3.5-flash-lite", "gemini-3.6-flash"],
    docsURL: "https://ai.google.dev/gemini-api/docs/openai",
    keyURL: "https://aistudio.google.com/apikey",
    pricingURL: "https://ai.google.dev/gemini-api/docs/billing",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "omit",
    reasoningEffort: "default",
    cost: "free",
    costNote: "Underlying Gemini model free-tier eligibility and quotas are the same account-level concerns as native Gemini; this beta compatibility layer does not guarantee free access.",
    note: "Uses Gemini’s beta OpenAI compatibility layer with temperature omitted for current models. Prefer the direct GenerateContent adapter for this CreVid scene workflow; keep this option for gateways or models that specifically require OpenAI-shaped requests.",
    status: "beta",
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    baseURL: "",
    baseURLPlaceholder: "https://api.cloudflare.com/client/v4/accounts/YOUR_ACCOUNT_ID/ai/v1",
    model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    modelPlaceholder: "A Workers AI model with JSON mode",
    modelSuggestions: ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct"],
    docsURL: "https://developers.cloudflare.com/workers-ai/features/json-mode/",
    keyURL: "https://dash.cloudflare.com/profile/api-tokens",
    pricingURL: "https://developers.cloudflare.com/workers-ai/platform/pricing/",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "omit",
    reasoningEffort: "default",
    cost: "free",
    costNote: "Workers Free includes 10,000 Neurons per day. A large scene prompt/output can consume that allocation; usage beyond it requires a paid plan.",
    note: "Enter your account ID in the base URL and use an API token with Workers AI permission. The selected model must support Chat Completions and JSON mode; model capacity and Neuron cost vary.",
  },
  {
    id: "cerebras",
    name: "Cerebras Inference",
    baseURL: "https://api.cerebras.ai/v1",
    baseURLPlaceholder: "https://api.cerebras.ai/v1",
    model: "gpt-oss-120b",
    modelPlaceholder: "Exact model in the Cerebras catalog",
    modelSuggestions: ["gpt-oss-120b", "qwen-3.8-27b"],
    docsURL: "https://inference-docs.cerebras.ai/capabilities/structured-outputs",
    keyURL: "https://cloud.cerebras.ai/",
    pricingURL: "https://inference-docs.cerebras.ai/support/rate-limits",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_completion_tokens",
    responseFormat: "json_object",
    temperatureMode: "omit",
    reasoningEffort: "low",
    cost: "freemium",
    costNote: "Current terms offer new accounts a $5 trial credit after adding a verified payment method; it expires after 30 days. There is no ongoing free tier, and later usage is paid.",
    note: "OpenAI-compatible Chat Completions with JSON object mode. Low reasoning is the starting point for the default model; use Custom if another model needs different reasoning, sampling, or token parameters.",
  },
  {
    id: "openai",
    name: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    baseURLPlaceholder: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    modelPlaceholder: "Model available to your key",
    docsURL: "https://platform.openai.com/docs/guides/structured-outputs",
    keyURL: "https://platform.openai.com/api-keys",
    pricingURL: "https://openai.com/api/pricing/",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_completion_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    cost: "paid",
    costNote: "Usage-based API pricing applies. CreVid does not promise free scene generation on this provider.",
    note: "Chat Completions with JSON mode. Parameter support varies by model, especially for reasoning models; use Custom when a model needs different fields.",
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
    pricingURL: "https://api-docs.deepseek.com/quick_start/pricing/",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    cost: "paid",
    costNote: "Current models use token-based pricing, including off-peak/peak rates. Check your balance and plan before testing.",
    note: "OpenAI-compatible Chat Completions with JSON Output. Current models may default to thinking mode; inspect the model guide and use Custom if its parameter rules differ.",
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
    pricingURL: "https://docs.mistral.ai/admin/billing-usage/usage-limits",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    cost: "paid",
    costNote: "Mistral’s current Free mode does not include API usage. API calls require pay-as-you-go credits or a plan that includes API usage.",
    note: "Uses Mistral’s OpenAI-compatible endpoint, which is separate from its native /v1 endpoint. Mistral labels this endpoint public preview, so behavior can change.",
    status: "preview",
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
    pricingURL: "https://azure.microsoft.com/en-us/pricing/details/cognitive-services/openai-service/",
    apiStyle: "openai-chat",
    authStyle: "api-key",
    tokenField: "max_completion_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    cost: "paid",
    costNote: "Usage is billed through your Azure resource. CreVid does not promise a free Azure OpenAI allocation.",
    note: "Uses the v1 /openai/v1 endpoint, api-key authentication, and your deployment name as the model. Older Azure endpoints with different auth/version rules may need a gateway.",
  },
  {
    id: "custom",
    name: "Custom compatible gateway",
    baseURL: "",
    baseURLPlaceholder: "https://provider.example/v1",
    model: "",
    modelPlaceholder: "Exact model identifier",
    docsURL: "https://platform.openai.com/docs/api-reference/chat/create",
    keyURL: "",
    apiStyle: "openai-chat",
    authStyle: "bearer",
    tokenField: "max_tokens",
    responseFormat: "json_object",
    temperatureMode: "default",
    reasoningEffort: "default",
    cost: "varies",
    costNote: "Cost, free quota, wire format, and model support depend entirely on your gateway or self-hosted server.",
    note: "Choose OpenAI Chat Completions or native Gemini GenerateContent, then set authentication, JSON, temperature, token, and reasoning compatibility explicitly.",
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
