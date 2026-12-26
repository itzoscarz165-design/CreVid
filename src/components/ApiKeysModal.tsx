import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Cloud,
  Info,
  KeyRound,
  Mic2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { CloudUser } from "../../shared/cloud.ts";
import type { PublicConfig } from "../types.ts";
import { Modal } from "./Modal.tsx";

interface ApiKeysModalProps {
  config: PublicConfig;
  cloudUser: CloudUser | null;
  onClose: () => void;
  onOpenConnection: () => void;
  onOpenNarration: () => void;
  onOpenAccount: () => void;
}

export function ApiKeysModal({ config, cloudUser, onClose, onOpenConnection, onOpenNarration, onOpenAccount }: ApiKeysModalProps) {
  return (
    <Modal
      title="API keys & connections"
      eyebrow="LOCAL SETUP · CHOOSE ONLY WHAT YOU NEED"
      onClose={onClose}
      className="api-keys-modal"
    >
      <div className="api-keys-hero">
        <span><KeyRound size={22} /></span>
        <div><strong>Start with 0 API keys</strong><p>The built-in demo, local library, JSON export, and silent video export already work. Add a key only for an optional live feature.</p></div>
      </div>

      <div className="api-key-summary" aria-label="API key quick answer">
        <div><strong>0</strong><span>Demo + silent export</span></div>
        <div><strong>1</strong><span>Live scene provider</span></div>
        <div><strong>+1</strong><span>Separate narration key</span></div>
      </div>

      <section className="key-compatibility-guide" aria-labelledby="key-compatibility-title">
        <div className="key-compatibility-heading"><Info size={16} /><div><strong id="key-compatibility-title">How to tell which key is which</strong><p>Check the selected model and API—not just the provider name or the way the key looks.</p></div></div>
        <div className="key-compatibility-grid">
          <div>
            <span>SCENE GENERATION</span>
            <strong>Chat/text key → JSON scene</strong>
            <p>Local Ollama, native Gemini, OpenRouter Free Models, Groq, Cloudflare, a labeled Cerebras trial, paid APIs, or a custom gateway. Local and free options appear first.</p>
            <small>Needs a compatible chat API and JSON output on the selected text model. Free/trial eligibility and quotas vary; scene and narration keys stay separate.</small>
          </div>
          <div>
            <span>NARRATION</span>
            <strong>Speech/TTS key → audio voice</strong>
            <p>Free-tier-eligible Gemini TTS first, then clearly labeled paid Groq, ElevenLabs, and OpenAI options, legacy Gemini GenerateContent, or a custom/keyless loopback gateway.</p>
            <small>Needs a text-to-speech model and voice enabled for your account. Free quotas and paid plan terms vary.</small>
          </div>
        </div>
        <p className="key-compatibility-warning"><CircleAlert size={14} /><span><strong>Same company ≠ automatic compatibility.</strong> A scene key may not include TTS access, and a TTS-only key cannot generate scenes. If one key explicitly includes both capabilities, you may enter it in both forms; CreVid keeps them separate and never reuses it automatically. Confirm model access in the dashboard, then choose <strong>Save & test</strong> and try the feature; tests can consume free quota or incur a charge.</span></p>
      </section>

      <div className="api-key-guide-grid">
        <section className="api-key-guide-card">
          <div className="api-key-card-heading"><span><Sparkles size={17} /></span><div><h3>Scene generation AI</h3><p>{config.mode === "live" ? "Connected" : "Optional · demo active"}</p></div></div>
          <strong className="api-key-card-count">1 key · choose one provider</strong>
          <p>For live Generate only. Use a chat/text model that returns JSON; a narration-only key will not work here. You do not need every provider.</p>
          <button className="secondary-modal-button" onClick={onOpenConnection}>{config.mode === "live" ? "Manage scene AI" : "Set up scene AI"}<ArrowRight size={13} /></button>
        </section>

        <section className="api-key-guide-card">
          <div className="api-key-card-heading"><span><Mic2 size={17} /></span><div><h3>AI narration voice</h3><p>{config.narration.configured ? "Connected · separate key" : "Optional · silent export active"}</p></div></div>
          <strong className="api-key-card-count">+1 separate TTS key · keyless loopback option</strong>
          <p>For spoken audio in Export only. Use a speech model and voice available to your account. Scene access does not guarantee narration access; silent export needs none.</p>
          <button className="secondary-modal-button" onClick={onOpenNarration}>{config.narration.configured ? "Manage narration" : "Set up narration"}<ArrowRight size={13} /></button>
        </section>

        <section className="api-key-guide-card api-key-cloud-card">
          <div className="api-key-card-heading"><span><Cloud size={17} /></span><div><h3>Account + cloud library</h3><p>{cloudUser ? `Signed in · ${cloudUser.email}` : config.cloud.configured ? "Ready · sign in" : "Optional · local library active"}</p></div>{cloudUser && <CheckCircle2 size={15} className="api-key-connected-icon" />}</div>
          <strong className="api-key-card-count">Supabase setup · not an AI key</strong>
          <p>On the computer running CreVid, configure a Supabase project URL and publishable/anon key. Then use your own email and password. Never use a service-role key.</p>
          <button className="secondary-modal-button" onClick={onOpenAccount}>{cloudUser ? "Manage cloud account" : "Set up cloud sync"}<ArrowRight size={13} /></button>
        </section>
      </div>

      <div className="api-keys-local-note"><ShieldCheck size={16} /><p><strong>Your AI keys stay on the computer running CreVid.</strong> They are not stored in GitHub or uploaded with your scenes. Cloud sync is optional and never uploads videos or AI keys.</p></div>
    </Modal>
  );
}
