import {
  ArrowRight,
  CheckCircle2,
  Cloud,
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
        <div><strong>Start with 0 API keys</strong><p>The demo director, local library, JSON export, and silent video export already work. Add a key only for an optional live feature.</p></div>
      </div>

      <div className="api-key-summary" aria-label="API key quick answer">
        <div><strong>0</strong><span>Demo + silent export</span></div>
        <div><strong>1</strong><span>Live scene provider</span></div>
        <div><strong>+1</strong><span>Separate narration key</span></div>
      </div>

      <div className="api-key-guide-grid">
        <section className="api-key-guide-card">
          <div className="api-key-card-heading"><span><Sparkles size={17} /></span><div><h3>Scene generation AI</h3><p>{config.mode === "live" ? "Connected" : "Optional · demo active"}</p></div></div>
          <strong className="api-key-card-count">1 key · choose one provider</strong>
          <p>OpenAI, OpenRouter, Groq, DeepSeek, Mistral, Gemini, Azure OpenAI, or a custom compatible provider. Local Ollama can be keyless. You do not need every provider.</p>
          <button className="secondary-modal-button" onClick={onOpenConnection}>{config.mode === "live" ? "Manage scene AI" : "Set up scene AI"}<ArrowRight size={13} /></button>
        </section>

        <section className="api-key-guide-card">
          <div className="api-key-card-heading"><span><Mic2 size={17} /></span><div><h3>AI narration voice</h3><p>{config.narration.configured ? "Connected · separate key" : "Optional · silent export active"}</p></div></div>
          <strong className="api-key-card-count">+1 separate TTS key</strong>
          <p>Groq Text to Speech, Gemini, ElevenLabs, or a compatible custom gateway. This key is separate from scene generation; silent export needs none.</p>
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
