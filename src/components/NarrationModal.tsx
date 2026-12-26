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
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { AI_PROVIDER_DOCS_CHECKED, isLoopbackBaseURL, PROVIDER_COST_LABELS } from "../../shared/providers.ts";
import {
  DEFAULT_NARRATION_PROVIDER_ID,
  getNarrationPreset,
  NARRATION_PRESETS,
  normalizeNarrationBaseURL,
} from "../../shared/narration.ts";
import type { NarrationApiStyle, NarrationAuthStyle, NarrationResponseFormat } from "../../shared/narration.ts";
import type { CloudUser } from "../../shared/cloud.ts";
import type { PublicConfig, ToastMessage } from "../types.ts";
import { CredentialChecklist } from "./CredentialChecklist.tsx";
import { Modal } from "./Modal.tsx";

interface NarrationModalProps {
  config: PublicConfig;
  cloudUser: CloudUser | null;
  onClose: () => void;
  onConfigChange: (config: PublicConfig) => void;
  notify: (text: string, type?: ToastMessage["type"]) => void;
}

type BusyAction = "test" | "save" | "save-test" | "disconnect" | null;
type FormStatus = { type: "success" | "error"; text: string } | null;

export function NarrationModal({ config, cloudUser, onClose, onConfigChange, notify }: NarrationModalProps) {
  const narration = config.narration;
  const initialPreset = getNarrationPreset(narration.provider || DEFAULT_NARRATION_PROVIDER_ID);
  const [provider, setProvider] = useState(narration.provider || DEFAULT_NARRATION_PROVIDER_ID);
  const [baseURL, setBaseURL] = useState(narration.baseURL || initialPreset.baseURL);
  const [model, setModel] = useState(narration.model || initialPreset.model);
  const [voice, setVoice] = useState(narration.voice || initialPreset.voice);
  const [apiStyle, setApiStyle] = useState<NarrationApiStyle>(narration.apiStyle || initialPreset.apiStyle);
  const [authStyle, setAuthStyle] = useState<NarrationAuthStyle>(narration.authStyle || initialPreset.authStyle);
  const [responseFormat, setResponseFormat] = useState<NarrationResponseFormat>(narration.responseFormat || initialPreset.responseFormat);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [status, setStatus] = useState<FormStatus>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const preset = getNarrationPreset(provider);
  const environmentManaged = narration.keySource === "environment";
  const localServer = isLoopbackBaseURL(baseURL);
  const keyRequired = !localServer;
  const destinationChanged = narration.configured && narration.keySource === "local" && (
    narration.provider !== provider
    || narration.baseURL !== normalizeNarrationBaseURL(baseURL)
    || narration.apiStyle !== apiStyle
    || narration.authStyle !== authStyle
  );
  const keyNeeded = keyRequired && (!narration.keyConfigured || destinationChanged);

  function selectProvider(id: string) {
    const next = getNarrationPreset(id);
    setProvider(id);
    setBaseURL(next.baseURL);
    setModel(next.model);
    setVoice(next.voice);
    setApiStyle(next.apiStyle);
    setAuthStyle(next.authStyle);
    setResponseFormat(next.responseFormat);
    setApiKey("");
    setStatus(null);
    setConfirmDisconnect(false);
  }

  function draft() {
    return {
      provider,
      baseURL: normalizeNarrationBaseURL(baseURL),
      model: model.trim(),
      voice: voice.trim(),
      apiKey: apiKey.trim(),
      apiStyle,
      authStyle,
      responseFormat,
    };
  }

  async function request<T>(url: string, method: string, includeDraft = true): Promise<T> {
    const response = await fetch(url, {
      method,
      headers: includeDraft ? { "Content-Type": "application/json" } : undefined,
      body: includeDraft ? JSON.stringify(draft()) : undefined,
    });
    const data = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(data.error || "The narration provider request failed");
    return data;
  }

  function errorStatus(error: unknown) {
    setStatus({ type: "error", text: error instanceof Error ? error.message : "The narration provider request failed" });
  }

  async function saveWithoutTest() {
    setBusy("save");
    setStatus(null);
    try {
      const saved = await request<PublicConfig>("/api/narration", "PUT");
      onConfigChange(saved);
      setApiKey("");
      setStatus({ type: "success", text: "Narration connection saved separately on this computer. No provider request was made." });
      notify("Narration provider saved");
    } catch (error) { errorStatus(error); } finally { setBusy(null); }
  }

  async function saveAndTest(event: FormEvent) {
    event.preventDefault();
    setBusy("save-test");
    setStatus(null);
    try {
      await request<{ ok: boolean }>("/api/narration/test", "POST");
      const saved = await request<PublicConfig>("/api/narration", "PUT");
      onConfigChange(saved);
      setApiKey("");
      setStatus({ type: "success", text: "Provider returned audio and the separate connection is saved. Export will also verify browser decoding and timing." });
      notify("Narration provider connected");
    } catch (error) { errorStatus(error); } finally { setBusy(null); }
  }

  async function testOnly() {
    setBusy("test");
    setStatus(null);
    try {
      const result = await request<{ model: string }>("/api/narration/test", "POST");
      setStatus({ type: "success", text: `Connected · ${result.model} returned audio. Browser decoding is checked during export.` });
    } catch (error) { errorStatus(error); } finally { setBusy(null); }
  }

  async function disconnect() {
    setBusy("disconnect");
    setStatus(null);
    try {
      const saved = await request<PublicConfig>("/api/narration", "DELETE", false);
      onConfigChange(saved);
      setApiKey("");
      setConfirmDisconnect(false);
      setStatus({ type: "success", text: "Saved narration key removed. Silent video export remains available." });
      notify("Narration provider disconnected", "info");
    } catch (error) { errorStatus(error); } finally { setBusy(null); }
  }

  return (
    <Modal title="AI narration" eyebrow="OPTIONAL · SEPARATE SPEECH/TTS + AUDIO KEY" onClose={() => { if (!busy) onClose(); }} className="connection-modal provider-setup-modal narration-modal">
      <CredentialChecklist config={config} cloudUser={cloudUser} />
      <div className="provider-purpose-note narration-purpose-note">
        <Mic2 size={16} />
        <div><strong>For narration: use a speech/TTS key, not just a scene key</strong><p>The key must have access to the selected text-to-speech model and voice, and return audio. Even at the same provider, scene access does not guarantee narration access. If the same key explicitly includes both capabilities, enter it here separately. Check TTS/model access in the dashboard, then choose <strong>Save & test narration</strong> and try an export; tests may incur a charge.</p></div>
      </div>
      <div className={`connection-hero ${narration.configured ? "live" : "demo"}`}>
        <span><Mic2 size={22} /></span>
        <div><strong>{narration.configured ? "Narration provider configured" : "Silent export remains ready"}</strong><p>{narration.configured ? `${narration.providerName} · ${narration.model} · ${narration.voice}` : "Connect a text-to-speech provider only when you want spoken AI narration in exported video."}</p></div>
      </div>
      {narration.setupError && <div className="provider-status error" role="alert"><CircleAlert size={16} /><span>{narration.setupError}</span></div>}
      {environmentManaged && <div className="provider-notice"><Info size={16} /><p>This connection is managed by separate <code>NARRATION_*</code> environment variables. Edit <code>.env</code> and restart to change it. The key cannot be viewed here.</p></div>}

      <form onSubmit={(event) => { void saveAndTest(event); }} className="provider-form narration-form" data-busy={busy ? "true" : "false"}>
        <label className="provider-field" htmlFor="narration-preset"><span>Narration provider · verified free-tier options first</span>
          <select id="narration-preset" data-autofocus value={provider} onChange={(event) => selectProvider(event.target.value)} disabled={environmentManaged || Boolean(busy)}>
            {NARRATION_PRESETS.map((item) => <option value={item.id} key={item.id}>{item.name} · {PROVIDER_COST_LABELS[item.cost]}{item.status ? ` · ${item.status}` : ""}</option>)}
          </select>
        </label>
        <div className="provider-preset-note">
          <span className={`provider-cost-badge ${preset.cost}`}>{PROVIDER_COST_LABELS[preset.cost]}</span>
          <p className="provider-cost-note">{preset.costNote}</p>
          <p className="provider-preset-description">{preset.note}</p>
          <div><a href={preset.docsURL} target="_blank" rel="noreferrer noopener">Compatibility docs <ExternalLink size={12} /></a>{preset.pricingURL && <a href={preset.pricingURL} target="_blank" rel="noreferrer noopener">Plan & limits <ExternalLink size={12} /></a>}{preset.keyURL && <a href={preset.keyURL} target="_blank" rel="noreferrer noopener">Get a key <ExternalLink size={12} /></a>}</div>
        </div>
        <div className="provider-test-note provider-plan-note"><Info size={14} /><p><strong>Plan labels are not guarantees.</strong> They summarize linked provider documentation checked {AI_PROVIDER_DOCS_CHECKED}. Free software, Demo mode, free quotas, trials, and paid API usage are different; review your dashboard before testing.</p></div>

        <label className="provider-field" htmlFor="narration-base-url"><span>Base URL</span>
          <input id="narration-base-url" type="url" value={baseURL} onChange={(event) => { setBaseURL(event.target.value); setStatus(null); }} placeholder={preset.baseURLPlaceholder} disabled={environmentManaged || Boolean(busy)} required spellCheck={false} />
          <small>Use the API root, not a Chat Completions endpoint. Remote URLs require HTTPS.</small>
        </label>
        <div className="provider-split-fields">
          <label className="provider-field" htmlFor="narration-model"><span>Model</span><input id="narration-model" list="narration-model-suggestions" value={model} onChange={(event) => { setModel(event.target.value); setStatus(null); }} placeholder={preset.modelPlaceholder} disabled={environmentManaged || Boolean(busy)} required spellCheck={false} /></label>
          <label className="provider-field" htmlFor="narration-voice"><span>Voice ID / name</span><input id="narration-voice" value={voice} onChange={(event) => { setVoice(event.target.value); setStatus(null); }} placeholder={preset.voicePlaceholder} disabled={environmentManaged || Boolean(busy)} required spellCheck={false} /></label>
        </div>
        <datalist id="narration-model-suggestions">{(preset.modelSuggestions || []).map((suggestion) => <option value={suggestion} key={suggestion} />)}</datalist>

        {(apiStyle === "openai-speech" || apiStyle === "elevenlabs") && <label className="provider-field" htmlFor="narration-format"><span>Audio output</span><select id="narration-format" value={responseFormat} onChange={(event) => setResponseFormat(event.target.value as NarrationResponseFormat)} disabled={environmentManaged || Boolean(busy)}><option value="wav">WAV · broad decoder support</option>{provider !== "groq" && <option value="mp3">MP3 · smaller download</option>}{provider !== "groq" && <option value="opus">Opus · supported gateways</option>}{apiStyle === "openai-speech" && provider !== "groq" && <><option value="flac">FLAC</option><option value="aac">AAC</option></>}</select><small>{provider === "groq" ? "Current Groq Orpheus models support WAV only." : "Export decodes this audio locally, then encodes AAC or Opus according to browser support."}</small></label>}

        {provider === "custom" && <fieldset className="provider-advanced" disabled={environmentManaged || Boolean(busy)}><legend>Custom wire compatibility</legend>
          <label htmlFor="narration-api-style">API shape<select id="narration-api-style" value={apiStyle} onChange={(event) => {
            const next = event.target.value as NarrationApiStyle;
            setApiStyle(next);
            if (next === "gemini-interactions" || next === "gemini-generate") setResponseFormat("wav");
            if (next === "elevenlabs" && (responseFormat === "flac" || responseFormat === "aac")) setResponseFormat("mp3");
          }}><option value="openai-speech">OpenAI-compatible /audio/speech</option><option value="gemini-interactions">Gemini Interactions</option><option value="gemini-generate">Gemini GenerateContent</option><option value="elevenlabs">ElevenLabs /text-to-speech</option></select></label>
          <label htmlFor="narration-auth-style">Authentication<select id="narration-auth-style" value={authStyle} onChange={(event) => setAuthStyle(event.target.value as NarrationAuthStyle)}><option value="bearer">Authorization: Bearer</option><option value="api-key">api-key header</option><option value="xi-api-key">xi-api-key header</option><option value="x-goog-api-key">x-goog-api-key header</option></select></label>
        </fieldset>}

        <label className="provider-field" htmlFor="narration-api-key"><span>Separate narration API key {localServer ? "· optional for a local server" : ""}</span><span className="provider-key-input"><KeyRound size={15} /><input id="narration-api-key" type={showKey ? "text" : "password"} value={apiKey} onChange={(event) => { setApiKey(event.target.value); setStatus(null); }} placeholder={environmentManaged ? "Managed by environment" : narration.keyConfigured && !destinationChanged ? "Saved separately · leave blank to keep" : keyRequired ? "Paste the narration key" : "Optional for this local server"} disabled={environmentManaged || Boolean(busy)} required={keyNeeded && !environmentManaged} autoComplete="off" data-1p-ignore data-lpignore="true" spellCheck={false} /><button type="button" className="icon-button" onClick={() => setShowKey((value) => !value)} aria-label={showKey ? "Hide narration API key" : "Show narration API key"} disabled={environmentManaged || Boolean(busy)}>{showKey ? <EyeOff size={15} /> : <Eye size={15} />}</button></span><small>{destinationChanged ? "Enter the narration key again because its provider or destination changed." : "This key is never inferred from your scene-generation provider."}</small></label>

        {status && <div className={`provider-status ${status.type}`} role={status.type === "error" ? "alert" : "status"}>{status.type === "success" ? <CheckCircle2 size={16} /> : <CircleAlert size={16} />}<span>{status.text}</span></div>}
        <div className="provider-test-note"><Info size={14} /><p><strong>Save & test</strong> synthesizes one short AI-generated voice clip; it can consume free quota or incur a provider charge. <strong>Save without testing</strong> makes no provider request.</p></div>
        {!environmentManaged ? <div className="provider-actions"><button className="primary-modal-button" type="submit" disabled={Boolean(busy)}>{busy === "save-test" ? <Loader2 size={15} className="spin" /> : <Mic2 size={15} />}{busy === "save-test" ? "Synthesizing & saving…" : "Save & test narration"}</button><button className="secondary-modal-button" type="button" onClick={() => void saveWithoutTest()} disabled={Boolean(busy)}>{busy === "save" ? <Loader2 size={15} className="spin" /> : <Save size={15} />}Save without testing</button></div> : <button className="secondary-modal-button" type="button" onClick={() => void testOnly()} disabled={Boolean(busy)}>{busy === "test" ? <Loader2 size={15} className="spin" /> : <Mic2 size={15} />}Test saved narration connection</button>}
      </form>

      {narration.configured && narration.keySource === "local" && <div className="provider-disconnect">{confirmDisconnect ? <div className="provider-confirm" role="group" aria-label="Confirm narration disconnect"><span>Remove only the saved narration key?</span><button type="button" className="danger-modal-button" onClick={() => void disconnect()} disabled={Boolean(busy)}>Yes, disconnect</button><button type="button" className="text-button" onClick={() => setConfirmDisconnect(false)} disabled={Boolean(busy)}>Cancel</button></div> : <button type="button" className="text-button danger-text" onClick={() => setConfirmDisconnect(true)} disabled={Boolean(busy)}><Trash2 size={14} /> Disconnect narration provider</button>}</div>}
      <div className="security-note"><ShieldCheck size={16} /><p>The narration key is sent only to CreVid’s backend and your chosen TTS provider. It is stored separately in Git-ignored <code>.crevid/narration.json</code> with owner-only permissions where supported, is never returned by the API or written to browser storage, and is never included in cloud project sync.</p></div>
    </Modal>
  );
}
