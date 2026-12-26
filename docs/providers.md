# AI provider compatibility and free-option guide

**Documentation checked:** 26 December 2026

CreVid starts in **Demo mode with 0 API keys**. Local Demo generation, directing tools, quality review, JSON export, and silent video export do not require a hosted AI provider. Hosted scene generation is optional and uses only the provider you explicitly configure. Narration has a separate free-first provider audit and credential flow; see [Optional AI narration](narration.md).

**Free and trial labels are starting points, not guarantees.** Account eligibility, verification, model access, rate limits, promotional credits, and prices can change. Open the preset’s **Plan & limits** link and check your own dashboard before testing. A connection test can consume free quota or incur a charge. CreVid never silently switches to Demo, another provider, or a paid model after a failure.

## Best options to try first

| Priority | Option | Current cost guidance | Compatibility and limitations |
| --- | --- | --- | --- |
| 1 | **Ollama (local)** | Self-hosted inference has no provider API fee; hardware and electricity still cost something. Ollama Cloud is separate. | OpenAI-compatible Chat Completions. The local default is keyless, but you must install Ollama and pull a capable JSON-compatible model. Local hardware limits apply. [Compatibility](https://docs.ollama.com/api/openai-compatibility) · [Cloud plans](https://ollama.com/pricing) |
| 2 | **Gemini GenerateContent (native)** | Google documents a Free usage tier for eligible projects and select models. The default `gemini-3.5-flash-lite` model card lists free-of-charge input/output; other models and projects can differ. | Native `generateContent`, `systemInstruction`, JSON response MIME type, and `x-goog-api-key`. This is CreVid’s direct Gemini scene adapter and default new-connection preset. Google labels GenerateContent **legacy but fully supported** and recommends Interactions for new projects; CreVid does not yet have a native Interactions scene adapter. Temperature is omitted for current Gemini models. [Model card](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) · [Billing and tiers](https://ai.google.dev/gemini-api/docs/billing) · [API status](https://ai.google.dev/gemini-api/docs/interactions) · [Structured output](https://ai.google.dev/gemini-api/docs/structured-output) |
| 3 | **OpenRouter Free Models** | The `openrouter/free` router and specific `:free` variants can route to free models without inference charge. Availability and rate limits are lower/changeable; paid models are optional. | OpenAI-compatible gateway. The free router randomly selects an available model that fits the request, so output is less repeatable. Enter a specific current `:free` variant when you need a stable model choice. [Free router](https://openrouter.ai/docs/guides/routing/routers/free-router) · [Compatibility](https://openrouter.ai/docs/guides/features/compatibility) |
| 4 | **GroqCloud** | Groq documents a Free tier; exact limits vary by account and model, so check your dashboard. Developer plans increase capacity and can be billed. | OpenAI-compatible Chat Completions and JSON output. The preset starts with `openai/gpt-oss-120b`, low reasoning, and provider-default sampling to preserve output-token budget. [Rate limits](https://console.groq.com/docs/rate-limits) · [Billing FAQ](https://console.groq.com/docs/billing-faqs) · [Structured Outputs](https://console.groq.com/docs/structured-outputs) |
| 5 | **Cloudflare Workers AI** | Workers Free includes **10,000 Neurons per day**. A large scene prompt and JSON output can consume that allocation; usage beyond it requires a paid plan. | OpenAI-compatible `/chat/completions`. Put your account ID in the base URL and choose a model that explicitly supports JSON mode. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [OpenAI compatibility](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/) · [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) |
| 6 | **Cerebras Inference — trial, not ongoing free** | Current terms describe a **$5 trial credit after adding a verified payment method**, expiring after 30 days. Cerebras explicitly says there is no permanently free tier; continued use requires purchased credits. | OpenAI-compatible Chat Completions with JSON object mode. The preset uses low reasoning and omits temperature as starting points; use Custom for models with different parameter rules. [Rate limits and trial FAQ](https://inference-docs.cerebras.ai/support/rate-limits) · [Structured Outputs](https://inference-docs.cerebras.ai/capabilities/structured-outputs) |

A small model can return valid JSON for the connection test yet still fail CreVid’s complex scene schema or six quality gates. Use **Save & test** for connectivity, then generate and review a real scene. A passed test is not a quality guarantee.

## All scene-provider presets

The connection dialog groups **Local & free-tier options**, **Trials & freemium credits**, **Paid / usage-based APIs**, and **Custom gateways** in that order.

| Preset | Plan label | CreVid wire handling |
| --- | --- | --- |
| Ollama (local) | Local · no API fee | OpenAI Chat Completions; loopback HTTP and a blank key are allowed. |
| Gemini GenerateContent (native) | Free tier available · legacy API | Native Gemini adapter with header-based key, JSON MIME type, and omitted temperature. Google still fully supports GenerateContent but recommends Interactions for new projects. |
| OpenRouter Free Models | Free tier available | OpenAI Chat Completions; defaults to `openrouter/free`. |
| GroqCloud | Free tier available | OpenAI Chat Completions, `max_completion_tokens`, low reasoning, omitted temperature. |
| Gemini OpenAI compatibility | Free tier available · beta | Gemini’s separate beta OpenAI compatibility layer with omitted temperature; the direct GenerateContent adapter is preferred for this CreVid workflow. |
| Cloudflare Workers AI | Free tier available | OpenAI Chat Completions with your account-specific `/ai/v1` base URL. |
| Cerebras Inference | Trial / credits | OpenAI Chat Completions, `max_completion_tokens`, low reasoning, omitted temperature. |
| OpenAI | Paid / usage-based | OpenAI Chat Completions and `max_completion_tokens`; reasoning-model rules vary. [Pricing](https://openai.com/api/pricing/) |
| DeepSeek | Paid / usage-based | OpenAI-compatible JSON Output; current thinking-mode and pricing rules must be checked. [Pricing](https://api-docs.deepseek.com/quick_start/pricing/) |
| Mistral AI | Paid / usage-based · preview | Mistral’s separate OpenAI-compatible endpoint. **Current Free mode does not include API usage**; credits or a plan with API usage are required. [Plan limits](https://docs.mistral.ai/admin/billing-usage/usage-limits) |
| Azure OpenAI | Paid / usage-based | Resource-specific `/openai/v1` URL, `api-key` header, and deployment name as model. |
| Custom compatible gateway | Plan varies | Selectable API shape, authentication, JSON enforcement, temperature, token field, and reasoning effort. |

Model names and suggestions are editable starting points, not promises of availability, capacity, price, free quota, or scene quality.

## Wire compatibility

### OpenAI-shaped Chat Completions

For `apiStyle: "openai-chat"`, CreVid sends:

```text
POST {baseURL}/chat/completions
```

The request contains `model`, `messages`, and the selected token-limit field. Custom gateways can also choose:

- **Authentication:** `Authorization: Bearer`, `api-key`, or `x-goog-api-key`.
- **JSON output:** `response_format: { "type": "json_object" }`, or **Prompt only** to omit `response_format`. The system prompt still requires JSON and CreVid still parses and validates it.
- **Temperature:** send CreVid’s value or omit it so the provider uses its default.
- **Token field:** `max_tokens` or `max_completion_tokens`.
- **Reasoning effort:** omit the field or send `none`, `low`, `medium`, or `high` as `reasoning_effort`. The selected model must support that value; otherwise the provider’s error is shown honestly.

Prompt-only mode can improve compatibility with gateways that reject `response_format`, but it does not make a weak model capable of producing the required scene. Validation and the single grounded repair remain mandatory.

### Native Gemini GenerateContent

For `apiStyle: "gemini-generate"`, CreVid sends:

```text
POST {baseURL}/models/{encodeURIComponent(model)}:generateContent
x-goog-api-key: YOUR_KEY
```

CreVid maps system messages to `systemInstruction`, user/assistant history to `contents` roles `user`/`model`, and reads text from `candidates[0].content.parts`. `generationConfig` contains `maxOutputTokens`, optional `temperature`, and—unless Prompt only is selected—`responseMimeType: "application/json"`.

Google’s [Interactions overview](https://ai.google.dev/gemini-api/docs/interactions) says Interactions is Generally Available and recommended for new projects, while the original GenerateContent API is legacy but remains fully supported. CreVid’s scene adapter currently targets GenerateContent; its narration adapter separately targets Interactions. This distinction is shown in the preset rather than presenting GenerateContent as Google’s newest interface.

The current Gemini scene presets **omit temperature**. Google’s [Gemini 3.6/3.5 migration notes](https://ai.google.dev/gemini-api/docs/generate-content/whats-new-gemini-3.6) say custom sampling parameters are deprecated for those models and future releases: in-range values are currently ignored, out-of-range values can fail, and future models may reject any custom value. Custom gateways and older models can still explicitly choose **Send CreVid’s temperature**.

OpenAI’s `reasoning_effort` is **not** sent to native Gemini. CreVid rejects that incompatible combination instead of silently ignoring it. Gemini thinking settings and output-token behavior remain model-specific; an empty response is reported rather than replaced with Demo.

Use the API root, such as `https://generativelanguage.googleapis.com/v1beta`, not a full `:generateContent` URL. Keys are sent in the `x-goog-api-key` header, not pasted into the URL.

## Other compatibility paths and exclusions

- **Anthropic native Messages API:** not directly supported because its endpoint, headers, request, and response envelope differ. Use OpenRouter or an OpenAI-compatible gateway for Claude models.
- **Hugging Face Inference Providers:** its OpenAI-compatible router can be tried through **Custom** with `https://router.huggingface.co/v1` and a suitably permissioned token. Current pricing documentation says free users receive no included monthly Inference Providers credits; credit purchase or a paid plan is required, so it is not presented as a free preset. [Compatibility](https://huggingface.co/docs/inference-providers/index) · [Pricing](https://huggingface.co/docs/inference-providers/pricing)
- **GitHub Models:** **not included**. GitHub says the playground, catalog, inference API, and BYOK were fully retired on **30 July 2026**. [GitHub notice](https://docs.github.com/github-models/prototyping-with-ai-models)
- **Gemini Interactions for scenes:** not yet a separate scene preset. GenerateContent remains supported for the current scene adapter; Interactions is used by the current Gemini narration preset. Do not copy Interactions request/response envelopes into GenerateContent.
- **Other native APIs:** changing only a base URL is insufficient when authentication, request fields, or response envelopes differ. Use a documented compatible gateway or a dedicated adapter.

## Environment-managed setup

`.env.example` starts with a blank-key, free-oriented native Gemini example. Environment variables take precedence over UI-saved settings. The historical `OPENAI_*` names are retained for compatibility, but they can configure any supported scene provider:

```dotenv
OPENAI_PROVIDER=gemini-native
OPENAI_API_KEY=
OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
OPENAI_MODEL=gemini-3.5-flash-lite
OPENAI_API_STYLE=gemini-generate
OPENAI_AUTH_STYLE=x-goog-api-key
OPENAI_TOKEN_FIELD=max_tokens
OPENAI_RESPONSE_FORMAT=json_object
OPENAI_TEMPERATURE_MODE=omit
OPENAI_REASONING_EFFORT=default
```

Optional overrides are `OPENAI_API_STYLE`, `OPENAI_AUTH_STYLE`, `OPENAI_TOKEN_FIELD`, `OPENAI_RESPONSE_FORMAT`, `OPENAI_TEMPERATURE_MODE`, and `OPENAI_REASONING_EFFORT`. `OPENAI_PROVIDER` is useful for presets such as Cloudflare or Azure whose base URL is account-specific. Keep the key blank to remain in Demo mode; for keyless local Ollama, explicitly select the Ollama preset/base URL.

## Local key storage and security

- The normal setup is **AI Connection → provider → base URL/model → API key → Save & test**.
- UI-saved settings are stored on the server machine in **`.crevid/provider.json`**. This directory is Git-ignored.
- New files use owner-only permissions (`0600`, and `0700` for a newly created directory) where supported. **The JSON file is not encrypted at rest.**
- The key is never returned by `/api/config` or another API and is not written to browser localStorage or sessionStorage. Leave the key field blank to retain it, enter a new key to replace it, or disconnect to delete it.
- Existing version-1 saved configurations remain readable; newly introduced compatibility fields receive backward-compatible defaults.
- Changing the provider, base URL, API style, or authentication destination requires entering the key again. This prevents a saved key from being forwarded to a new destination accidentally. JSON, temperature, token-field, model, and reasoning changes do not change the credential destination.
- Remote providers require HTTPS. HTTP is allowed only for loopback servers such as local Ollama.
- Environment variables take precedence over UI-saved settings. An environment-managed connection is read-only in the UI and can be tested without revealing its key.
- Host and same-origin checks protect the local API. For a local-only installation, set `HOST=127.0.0.1`. Additional trusted LAN hostnames can be set with `CREVID_ALLOWED_HOSTS`.
- **Do not enter a real key through a shared preview, tunnel, or untrusted URL.** Use the trusted local CreVid address instead.
- Scene and narration credentials remain separate. A scene key is never reused implicitly for TTS, and a TTS-only key cannot generate scenes.

## Connection tests and verification limits

**Save & test** sends one small request using the selected wire format and asks for `{"ok":true}`. It checks network access, authentication, model access, selected compatibility fields, and whether the response contains the expected JSON. Prompt-only mode still requires parseable JSON. **Save without testing** stores settings without contacting the provider.

The repository tests OpenAI-shaped and native Gemini envelopes, role mapping, header authentication, redaction, optional fields, backward-compatible saved settings, and failure behavior with **mock providers**. Narration request/audio envelopes are separately mock-tested; see the [narration verification limits](narration.md#verification-limit). No real hosted scene or narration provider credential was used for this milestone. Mock success does not prove your account, model, free quota, payment plan, audio output, or complex scene output works; verify those separately with your own small test and spending limits.
