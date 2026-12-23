# AI provider compatibility

**Documentation checked:** 20 December 2026

**App contract:** `POST {baseURL}/chat/completions` with a model, messages, and `response_format: { "type": "json_object" }`.

CreVid also validates the returned scene against its own schema and all six quality gates. A provider can support Chat Completions but still be unsuitable if the selected model cannot produce the required JSON or does not support the request parameters.

**These presets are for scene generation, not narration.** Use a chat/text key with access to the selected JSON-capable model. A text-to-speech-only key will not work here, even when it comes from the same company. Check model access in the provider dashboard and use **Save & test** for the actual account and model.

## Presets available in AI Connection

| Provider | Documented compatibility | CreVid handling and limitations |
| --- | --- | --- |
| **OpenAI** | Chat Completions supports JSON mode; Structured Outputs is preferred when supported. [Docs](https://platform.openai.com/docs/guides/structured-outputs) | Bearer auth and `max_completion_tokens`. Reasoning models can have different parameter rules. Edit the model to one available to the key. |
| **OpenRouter** | OpenAI-compatible Chat Completions and JSON modes across a model gateway. [Docs](https://openrouter.ai/docs/guides/features/compatibility) | Bearer auth and `max_tokens`. JSON support depends on the selected model **and routing endpoint**. This is the easiest preset for trying Claude models without a native Anthropic adapter. |
| **Groq** | OpenAI-compatible Chat Completions with JSON mode on supported models. [Docs](https://console.groq.com/docs/api-reference) | Uses `https://api.groq.com/openai/v1`, Bearer auth, and `max_completion_tokens`. |
| **DeepSeek** | OpenAI-compatible Chat Completions with JSON Output. [Docs](https://api-docs.deepseek.com/guides/json_mode/) | Uses `https://api.deepseek.com`, Bearer auth, and `max_tokens`. The prompt already instructs the model to return JSON. |
| **Mistral AI** | Mistral provides a separate OpenAI-compatible endpoint. [Docs](https://docs.mistral.ai/inference/conversations/chat-completion) | Uses `https://api.mistral.ai/openai/v1`, not the native `https://api.mistral.ai/v1` endpoint. Mistral labels this endpoint **public preview**, so behavior can change. |
| **Gemini** | Gemini offers an OpenAI compatibility layer and structured output. [Docs](https://ai.google.dev/gemini-api/docs/openai) | Uses `https://generativelanguage.googleapis.com/v1beta/openai`. Google labels the compatibility layer **beta**. Edit the model to one available to the key and use the connection test. |
| **Ollama** | Ollama supports a subset of the OpenAI API, including Chat Completions and `response_format`. [Docs](https://docs.ollama.com/api/openai-compatibility) | Local default: `http://127.0.0.1:11434/v1`; no key is required and the model must already be pulled. Ollama Cloud requires its own key and a cloud base URL. Model capability and local hardware vary. |
| **Azure OpenAI** | Microsoft Foundry’s v1 OpenAI endpoint supports Chat Completions and JSON mode. [Docs](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/json-mode) | Enter the resource’s `/openai/v1` base URL. Uses the `api-key` header and the **deployment name** as the model. Older Azure endpoints with different auth/version rules may need a gateway. |
| **Custom OpenAI-compatible** | For other gateways and self-hosted servers implementing the same contract. | Choose Bearer or `api-key` authentication and `max_tokens` or `max_completion_tokens`. Remote endpoints must use HTTPS; loopback endpoints may use HTTP. |

Model names in presets are editable starting points, not a promise of availability, price, free tier, or access on a particular account. Provider model lists and parameter support change over time.

## Other documented APIs

- **xAI:** its Chat Completions endpoint is now described as legacy, although the documented API accepts OpenAI-style requests and `json_object`. It is available through **Custom**, not a recommended preset. New integrations should check xAI’s current Responses API guidance. [Chat Completions](https://docs.x.ai/developers/model-capabilities/legacy/chat-completions) · [Structured Outputs](https://docs.x.ai/docs/guides/structured-outputs)
- **Anthropic native Messages API:** **not directly compatible**. It uses `/v1/messages`, Anthropic-specific headers, and a different response envelope. [Docs](https://docs.anthropic.com/en/api/getting-started) Use OpenRouter or another OpenAI-compatible gateway for Claude models, or wait for a dedicated CreVid adapter.
- **Native provider APIs generally:** changing only the base URL is not enough when authentication, request fields, or response envelopes differ. Use a compatible gateway or a dedicated adapter.

## Local key storage and security

- The normal setup is **AI Connection → provider → base URL/model → API key → Save & test**.
- UI-saved settings are stored on the server machine in **`.crevid/provider.json`**. This directory is Git-ignored.
- New files use owner-only permissions (`0600`, and `0700` for a newly created directory) where the operating system supports them. **The JSON file is not encrypted at rest**; it relies on the local OS account and file permissions.
- The key is never returned by `/api/config` or any other API and is not written to browser localStorage or sessionStorage. Leave the key field blank to retain it, enter a new key to replace it, or disconnect to delete it.
- Changing the provider, base URL, or authentication destination requires entering the key again. This prevents a saved key from being forwarded to a new destination accidentally.
- Remote providers require HTTPS. HTTP is allowed only for loopback servers such as local Ollama.
- Environment variables take precedence over UI-saved settings. An environment-managed connection is read-only in the UI and can be tested without revealing its key.
- Host and same-origin checks protect the local API. For a local-only installation, set `HOST=127.0.0.1`. Additional trusted LAN hostnames can be set with `CREVID_ALLOWED_HOSTS`.
- **Do not enter a real key through a shared preview, tunnel, or untrusted URL.** Use the trusted local CreVid address instead.

## Connection tests and verification limits

**Save & test** sends one small Chat Completions request asking for `{"ok":true}` with JSON mode enabled. It verifies network access, authentication, the selected model, the token-field choice, and JSON output. The provider may charge for this request. **Save without testing** stores the settings without contacting the provider.

The CreVid repository tests these flows with mock providers. No real provider credentials were used while building this milestone, so documented compatibility is not a substitute for testing a specific account and model.
