import {
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Mic2,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  AI_PROVIDER_DOCS_CHECKED,
  DEFAULT_PROVIDER_ID,
  getProviderPreset,
  isLoopbackBaseURL,
  normalizeBaseURL,
  PROVIDER_COST_LABELS,
  PROVIDER_PRESETS,
} from "../../shared/providers.ts";
import type {
  ProviderApiStyle,
  ProviderAuthStyle,
  ProviderCost,
  ProviderDraft,
  ProviderReasoningEffort,
  ProviderResponseFormat,
  ProviderTemperatureMode,
  ProviderTokenField,
} from "../../shared/providers.ts";
import type { CloudUser } from "../../shared/cloud.ts";
import type { PublicConfig, ToastMessage } from "../types.ts";
import { CredentialChecklist } from "./CredentialChecklist.tsx";
import { Modal } from "./Modal.tsx";

interface ConnectionModalProps {
  config: PublicConfig;
  cloudUser: CloudUser | null;
  onClose: () => void;
  onConfigChange: (config: PublicConfig) => void;
  onOpenNarration: () => void;
  notify: (text: string, type?: ToastMessage["type"]) => void;
}

type BusyAction = "test" | "save" | "save-test" | "disconnect" | null;
type FormStatus = { type: "success" | "error"; text: string } | null;

const PROVIDER_GROUPS: { label: string; costs: ProviderCost[] }[] = [
  { label: "Local & free-tier options", costs: ["local", "free"] },
  { label: "Trials & freemium credits", costs: ["freemium"] },
  { label: "Paid / usage-based APIs", costs: ["paid"] },
  { label: "Custom gateways", costs: ["varies"] },
];

export function ConnectionModal({ config, cloudUser, onClose, onConfigChange, onOpenNarration, notify }: ConnectionModalProps) {
  const initialPreset = getProviderPreset(config.provider || DEFAULT_PROVIDER_ID);
  const [provider, setProvider] = useState(config.provider || DEFAULT_PROVIDER_ID);
  const [baseURL, setBaseURL] = useState(config.baseURL || initialPreset.baseURL);
  const [model, setModel] = useState(config.model || initialPreset.model);
  const [apiKey, setApiKey] = useState("");
  const [apiStyle, setApiStyle] = useState<ProviderApiStyle>(config.apiStyle || initialPreset.apiStyle);
  const [authStyle, setAuthStyle] = useState<ProviderAuthStyle>(config.authStyle || initialPreset.authStyle);
  const [tokenField, setTokenField] = useState<ProviderTokenField>(config.tokenField || initialPreset.tokenField);
  const [responseFormat, setResponseFormat] = useState<ProviderResponseFormat>(config.responseFormat || initialPreset.responseFormat);
  const [temperatureMode, setTemperatureMode] = useState<ProviderTemperatureMode>(config.temperatureMode || initialPreset.temperatureMode);
  const [reasoningEffort, setReasoningEffort] = useState<ProviderReasoningEffort>(config.reasoningEffort || initialPreset.reasoningEffort);
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [status, setStatus] = useState<FormStatus>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const preset = getProviderPreset(provider);
  const environmentManaged = config.keySource === "environment";
  const localServer = isLoopbackBaseURL(baseURL);
  const keyRequired = !localServer;
  const destinationChanged = config.mode === "live" && config.keySource === "local" && (
    config.provider !== provider
    || config.baseURL !== normalizeBaseURL(baseURL)
    || config.apiStyle !== apiStyle
    || config.authStyle !== authStyle
  );
  const keyNeeded = keyRequired && (!config.keyConfigured || destinationChanged);

  function selectProvider(id: string) {
    const next = getProviderPreset(id);
    setProvider(id);
    setBaseURL(next.baseURL);
    setModel(next.model);
    setApiStyle(next.apiStyle);
    setAuthStyle(next.authStyle);
    setTokenField(next.tokenField);
    setResponseFormat(next.responseFormat);
    setTemperatureMode(next.temperatureMode);
    setReasoningEffort(next.reasoningEffort);
    setApiKey("");
    setStatus(null);
    setConfirmDisconnect(false);
  }

  function draft(): ProviderDraft {
    return {
      provider,
      baseURL: normalizeBaseURL(baseURL),
      model: model.trim(),
      apiKey: apiKey.trim(),
      apiStyle,
      authStyle,
      tokenField,
      responseFormat,
      temperatureMode,
      reasoningEffort,
    };
  }

  async function request<T>(url: string, method: string, includeDraft = true): Promise<T> {
    const response = await fetch(url, {
      method,
      headers: includeDraft ? { "Content-Type": "application/json" } : undefined,
      body: includeDraft ? JSON.stringify(draft()) : undefined,
    });
    const data = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(data.error || "The provider request failed");
    return data;
  }

  function errorStatus(error: unknown) {
    setStatus({ type: "error", text: error instanceof Error ? error.message : "The provider request failed" });
  }

  async function testOnly() {
    setBusy("test");
    setStatus(null);
    try {
      const result = await request<{ provider: string; model: string }>("/api/provider/test", "POST");
      setStatus({ type: "success", text: `Connected · ${result.model} returned valid JSON.` });
    } catch (error) {
      errorStatus(error);
    } finally {
      setBusy(null);
    }
  }

  async function saveWithoutTest() {
    setBusy("save");
    setStatus(null);
    try {
      const saved = await request<PublicConfig>("/api/provider", "PUT");
      onConfigChange(saved);
      setApiKey("");
      setStatus({ type: "success", text: "Connection saved on this computer. No provider request was made." });
      notify("AI connection saved on this computer");
    } catch (error) {
      errorStatus(error);
    } finally {
      setBusy(null);
    }
  }

  async function saveAndTest(event: FormEvent) {
    event.preventDefault();
    setBusy("save-test");
    setStatus(null);
    try {
      await request<{ ok: boolean }>("/api/provider/test", "POST");
      const saved = await request<PublicConfig>("/api/provider", "PUT");
      onConfigChange(saved);
      setApiKey("");
      setStatus({ type: "success", text: "Connected and saved on this computer. The JSON test passed; try a scene to verify generation and quality." });
      notify("AI provider connected and saved");
    } catch (error) {
      errorStatus(error);
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    setBusy("disconnect");
    setStatus(null);
    try {
      const saved = await request<PublicConfig>("/api/provider", "DELETE", false);
      onConfigChange(saved);
      setApiKey("");
      setConfirmDisconnect(false);
      setStatus({ type: "success", text: "Saved connection removed. The built-in demo is active." });
      notify("AI provider disconnected", "info");
    } catch (error) {
      errorStatus(error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      title="AI connection"
      eyebrow="SCENE GENERATION · CHAT/TEXT + JSON KEY"
      onClose={() => { if (!busy) onClose(); }}
      className="connection-modal provider-setup-modal"
    >
      <div className={`connection-hero ${config.mode}`}>
        <span>{config.mode === "live" ? <Sparkles size={22} /> : <WandSparkles size={22} />}</span>
        <div>
          <strong>{config.mode === "live" ? "Live scene AI configured" : "Built-in demo active"}</strong>
          <p>{config.mode === "live"
            ? `${config.providerName || "Provider"} · ${config.model || "configured model"}. ${config.keySource === "environment" ? "Managed by environment variables." : "Saved only on the computer running CreVid."}`
            : "Create local storyboards now, or connect your own provider for live generation."}</p>
        </div>
      </div>

      <CredentialChecklist config={config} cloudUser={cloudUser} />
      <div className="provider-purpose-note">
        <Sparkles size={16} />
        <div><strong>For scenes: use a chat/text key, not a TTS-only key</strong><p>The key must have access to the selected text model and its chat API with JSON output. CreVid supports OpenAI-shaped Chat Completions and native Gemini GenerateContent. Check model access in the provider dashboard; <strong>Save & test</strong> checks the connection and JSON response, then try a scene. Tests may consume free quota or incur a charge.</p></div>
      </div>

      {config.setupError && <div className="provider-status error" role="alert"><CircleAlert size={16} /><span>{config.setupError}</span></div>}
      {environmentManaged && (
        <div className="provider-notice"><Info size={16} /><p>This connection is managed by <code>OPENAI_*</code> environment variables. Edit <code>.env</code> and restart to change it. The key cannot be viewed here.</p></div>
      )}

      <form onSubmit={(event) => { void saveAndTest(event); }} className="provider-form" data-busy={busy ? "true" : "false"}>
        <label className="provider-field" htmlFor="provider-preset">
          <span>Scene provider · local and free options first</span>
          <select id="provider-preset" data-autofocus value={provider} onChange={(event) => selectProvider(event.target.value)} disabled={environmentManaged || Boolean(busy)}>
            {PROVIDER_GROUPS.map((group) => (
              <optgroup label={group.label} key={group.label}>
                {PROVIDER_PRESETS.filter((item) => group.costs.includes(item.cost)).map((item) => (
                  <option value={item.id} key={item.id}>{item.name} · {PROVIDER_COST_LABELS[item.cost]}{item.status ? ` · ${item.status}` : ""}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <div className="provider-preset-note">
          <span className={`provider-cost-badge ${preset.cost}`}>{PROVIDER_COST_LABELS[preset.cost]}</span>
          <p className="provider-cost-note">{preset.costNote}</p>
          <p className="provider-preset-description">{preset.note}</p>
          <p className="provider-wire-summary">
            {apiStyle === "gemini-generate" ? "Native GenerateContent" : "OpenAI Chat Completions"} · {responseFormat === "json_object" ? "JSON enforcement on" : "prompt-only JSON"} · {temperatureMode === "omit" ? "temperature omitted" : "temperature sent"}{apiStyle === "openai-chat" ? ` · reasoning: ${reasoningEffort}` : ""}
          </p>
          <div>
            <a href={preset.docsURL} target="_blank" rel="noreferrer noopener">Compatibility docs <ExternalLink size={12} /></a>
            {preset.pricingURL && <a href={preset.pricingURL} target="_blank" rel="noreferrer noopener">Plan & limits <ExternalLink size={12} /></a>}
            {preset.keyURL && <a href={preset.keyURL} target="_blank" rel="noreferrer noopener">Get a key <ExternalLink size={12} /></a>}
          </div>
        </div>
        <div className="provider-test-note provider-plan-note"><Info size={14} /><p><strong>Plan labels are not guarantees.</strong> They summarize linked provider documentation checked {AI_PROVIDER_DOCS_CHECKED}. Account eligibility, verification, model access, quotas, and prices can change; review your dashboard before testing.</p></div>

        <label className="provider-field" htmlFor="provider-base-url">
          <span>Base URL</span>
          <input
            id="provider-base-url"
            type="url"
            value={baseURL}
            onChange={(event) => { setBaseURL(event.target.value); setStatus(null); }}
            placeholder={preset.baseURLPlaceholder}
            disabled={environmentManaged || Boolean(busy)}
            required
            spellCheck={false}
          />
          <small>{apiStyle === "gemini-generate" ? "Use the API root, such as /v1beta—not a /models/...:generateContent URL." : "Include /v1 when required. Do not include /chat/completions."} Remote URLs require HTTPS.</small>
        </label>

        <label className="provider-field" htmlFor="provider-model">
          <span>Model</span>
          <input
            id="provider-model"
            list="provider-model-suggestions"
            value={model}
            onChange={(event) => { setModel(event.target.value); setStatus(null); }}
            placeholder={preset.modelPlaceholder}
            disabled={environmentManaged || Boolean(busy)}
            required
            spellCheck={false}
          />
          <small>Use the exact model ID available to your key. Suggestions are starting points, not a promise of access, JSON support, or free quota.</small>
        </label>
        <datalist id="provider-model-suggestions">
          {(preset.modelSuggestions || []).map((suggestion) => <option value={suggestion} key={suggestion} />)}
        </datalist>

        <label className="provider-field" htmlFor="provider-api-key">
          <span>API key {localServer ? "· optional for a local server" : ""}</span>
          <span className="provider-key-input">
            <KeyRound size={15} />
            <input
              id="provider-api-key"
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(event) => { setApiKey(event.target.value); setStatus(null); }}
              placeholder={environmentManaged ? "Managed by environment" : config.keyConfigured && !destinationChanged ? "Saved · leave blank to keep" : keyRequired ? "Paste your API key" : "Optional for this local server"}
              disabled={environmentManaged || Boolean(busy)}
              required={keyNeeded && !environmentManaged}
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              spellCheck={false}
            />
            <button type="button" className="icon-button" onClick={() => setShowKey((value) => !value)} aria-label={showKey ? "Hide API key" : "Show API key"} disabled={environmentManaged || Boolean(busy)}>
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </span>
          <small>{destinationChanged ? "Enter the key again because the provider, API style, authentication, or destination changed." : config.keyConfigured ? "Leave blank to keep the saved key, or enter a new one to replace it." : "Never paste a key into chat or commit it to Git."}</small>
        </label>

        {provider === "custom" && (
          <fieldset className="provider-advanced" disabled={environmentManaged || Boolean(busy)}>
            <legend>Custom wire compatibility</legend>
            <label htmlFor="provider-api-style">API shape
              <select id="provider-api-style" value={apiStyle} onChange={(event) => {
                const next = event.target.value as ProviderApiStyle;
                setApiStyle(next);
                if (next === "gemini-generate") setReasoningEffort("default");
                setStatus(null);
              }}>
                <option value="openai-chat">OpenAI Chat Completions</option>
                <option value="gemini-generate">Native Gemini GenerateContent</option>
              </select>
            </label>
            <label htmlFor="provider-auth-style">Authentication
              <select id="provider-auth-style" value={authStyle} onChange={(event) => setAuthStyle(event.target.value as ProviderAuthStyle)}>
                <option value="bearer">Authorization: Bearer</option>
                <option value="api-key">api-key header</option>
                <option value="x-goog-api-key">x-goog-api-key header</option>
              </select>
            </label>
            <label htmlFor="provider-response-format">JSON output
              <select id="provider-response-format" value={responseFormat} onChange={(event) => setResponseFormat(event.target.value as ProviderResponseFormat)}>
                <option value="json_object">{apiStyle === "gemini-generate" ? "application/json response MIME type" : "response_format: json_object"}</option>
                <option value="prompt-only">Prompt only · omit enforcement field</option>
              </select>
            </label>
            <label htmlFor="provider-temperature-mode">Temperature
              <select id="provider-temperature-mode" value={temperatureMode} onChange={(event) => setTemperatureMode(event.target.value as ProviderTemperatureMode)}>
                <option value="default">Send CreVid’s temperature</option>
                <option value="omit">Omit · use provider default</option>
              </select>
            </label>
            {apiStyle === "openai-chat" ? (
              <>
                <label htmlFor="provider-token-field">Token limit field
                  <select id="provider-token-field" value={tokenField} onChange={(event) => setTokenField(event.target.value as ProviderTokenField)}>
                    <option value="max_tokens">max_tokens</option>
                    <option value="max_completion_tokens">max_completion_tokens</option>
                  </select>
                </label>
                <label htmlFor="provider-reasoning-effort">Reasoning effort
                  <select id="provider-reasoning-effort" value={reasoningEffort} onChange={(event) => setReasoningEffort(event.target.value as ProviderReasoningEffort)}>
                    <option value="default">Provider default · omit field</option>
                    <option value="none">none</option>
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                  </select>
                </label>
              </>
            ) : (
              <p className="provider-advanced-note">Native Gemini uses <code>maxOutputTokens</code>. OpenAI’s token-field and <code>reasoning_effort</code> fields are not sent; reasoning stays at Provider default.</p>
            )}
          </fieldset>
        )}

        {status && (
          <div className={`provider-status ${status.type}`} role={status.type === "error" ? "alert" : "status"}>
            {status.type === "success" ? <CheckCircle2 size={16} /> : <CircleAlert size={16} />}
            <span>{status.text}</span>
          </div>
        )}

        <div className="provider-test-note"><Info size={14} /><p><strong>Save & test</strong> sends one small JSON request; it can consume free quota or incur a charge. A passed test does not prove a complex scene will pass quality. <strong>Save without testing</strong> makes no provider request.</p></div>

        {!environmentManaged && (
          <div className="provider-actions">
            <button className="primary-modal-button" type="submit" disabled={Boolean(busy)}>
              {busy === "save-test" ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {busy === "save-test" ? "Testing & saving…" : "Save & test"}
            </button>
            <button className="secondary-modal-button" type="button" onClick={() => void saveWithoutTest()} disabled={Boolean(busy)}>
              {busy === "save" ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              Save without testing
            </button>
          </div>
        )}
        {environmentManaged && (
          <button className="secondary-modal-button" type="button" onClick={() => void testOnly()} disabled={Boolean(busy)}>
            {busy === "test" ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            {busy === "test" ? "Testing…" : "Test saved connection"}
          </button>
        )}
      </form>

      {config.mode === "live" && config.keySource === "local" && (
        <div className="provider-disconnect">
          {confirmDisconnect ? (
            <div className="provider-confirm" role="group" aria-label="Confirm provider disconnect">
              <span>Remove the saved key and return to Demo mode?</span>
              <button type="button" className="danger-modal-button" onClick={() => void disconnect()} disabled={Boolean(busy)}>{busy === "disconnect" ? "Removing…" : "Yes, disconnect"}</button>
              <button type="button" className="text-button" onClick={() => setConfirmDisconnect(false)} disabled={Boolean(busy)}>Cancel</button>
            </div>
          ) : (
            <button type="button" className="text-button danger-text" onClick={() => setConfirmDisconnect(true)} disabled={Boolean(busy)}><Trash2 size={14} /> Disconnect saved provider</button>
          )}
        </div>
      )}

      <div className="narration-setup-card"><span><Mic2 size={18} /></span><div><strong>Optional AI narration</strong><p>{config.narration.configured ? `${config.narration.providerName} is connected with a separate key.` : "Add a separate text-to-speech key for narrated MP4 or WebM export. Silent export needs no key."}</p></div><button type="button" className="secondary-modal-button" onClick={onOpenNarration} disabled={Boolean(busy)}>{config.narration.configured ? "Manage narration" : "Set up narration"}</button></div>

      <div className="security-note"><ShieldCheck size={16} /><p>The key is sent only to CreVid’s backend and your chosen provider. Saved keys stay on the server machine with owner-only file permissions where supported. The API never returns the key, and CreVid never writes it to browser storage. Use this form only on a trusted local URL.</p></div>
      <p className="provider-native-note">Native Gemini GenerateContent is supported. Native Anthropic Messages API is not directly compatible; for Claude models, choose OpenRouter or an OpenAI-compatible gateway. Scene and narration credentials remain separate.</p>
    </Modal>
  );
}
