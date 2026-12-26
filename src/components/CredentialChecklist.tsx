import { CheckCircle2, Cloud, KeyRound, Mic2, Sparkles } from "lucide-react";
import type { CloudUser } from "../../shared/cloud.ts";
import type { PublicConfig } from "../types.ts";

export function CredentialChecklist({ config, cloudUser = null }: { config: PublicConfig; cloudUser?: CloudUser | null }) {
  const rows = [
    {
      icon: Sparkles,
      title: "Scene generation AI",
      status: config.mode === "live" ? "Connected" : "Optional · Demo active",
      detail: config.mode === "live"
        ? `${config.providerName || "Provider"} · ${config.keyConfigured ? (config.keySource === "environment" ? "environment managed" : "1 chat/text key saved on this server") : "keyless loopback provider configured"}`
        : "Demo needs 0 keys. For live Generate, use 1 compatible chat/text key with JSON support—not a TTS-only key. Local Ollama can be keyless; local/free presets are listed first.",
      connected: config.mode === "live",
    },
    {
      icon: Mic2,
      title: "AI narration voice",
      status: config.narration.configured ? (config.narration.keyConfigured ? "Connected · separate key" : "Connected · keyless local") : "Optional · not connected",
      detail: config.narration.configured
        ? `${config.narration.providerName || "Narration provider"} · ${config.narration.model || "configured speech model"}`
        : "For spoken export, use a separate TTS key with speech-model access, or a keyless loopback gateway. Free-first presets and paid plans are labeled; a scene key may not work.",
      connected: config.narration.configured,
    },
    {
      icon: Cloud,
      title: "Account + cloud library",
      status: cloudUser ? "Signed in" : config.cloud.configured ? "Ready · sign in" : "Optional · local library active",
      detail: cloudUser
        ? `${cloudUser.email} · Manual sync only; sign out retains local scenes.`
        : config.cloud.configured
          ? "Server URL + publishable key configured. Sign in with your own email and password."
          : "Local mode needs 0 keys. Cloud needs a server-configured Supabase URL/public key and your account.",
      connected: Boolean(cloudUser),
    },
  ];
  return (
    <section className="credential-checklist" aria-label="Credential checklist">
      <div className="credential-heading"><KeyRound size={15} /><div><strong>Which keys do you need?</strong><p>Demo + silent local export: <b>0 AI keys</b> · Live generation: <b>1</b> · AI narration: <b>+1 separate key</b>. Check the model/API, not just the provider name.</p></div></div>
      <div className="credential-rows">
        {rows.map((row) => (
          <div className="credential-row" key={row.title}>
            <span className="credential-row-icon"><row.icon size={15} /></span>
            <div><strong>{row.title}</strong><p>{row.detail}</p></div>
            <span className={row.connected ? "credential-status connected" : "credential-status"}>{row.connected && <CheckCircle2 size={11} />}{row.status}</span>
          </div>
        ))}
      </div>
      <p className="credential-footnote">A provider’s name alone does not prove compatibility. Confirm the selected model in its dashboard, then use Save & test. AI keys stay on the CreVid server; Supabase uses a public publishable key plus row-level security—never a service-role key. Account passwords go only to Supabase.</p>
    </section>
  );
}
