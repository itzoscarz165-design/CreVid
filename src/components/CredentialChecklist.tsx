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
        ? `${config.providerName || "Provider"} · ${config.keySource === "environment" ? "environment managed" : "1 key saved on this server"}`
        : "Demo needs 0 keys. Add 1 provider key only for live Generate.",
      connected: config.mode === "live",
    },
    {
      icon: Mic2,
      title: "AI narration voice",
      status: config.narration.configured ? "Connected · separate key" : "Optional · not connected",
      detail: config.narration.configured
        ? `${config.narration.providerName || "Narration provider"} · ${config.narration.model || "configured model"}`
        : "Add 1 separate text-to-speech key for audio. Silent export needs none.",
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
      <div className="credential-heading"><KeyRound size={15} /><div><strong>Which keys do you need?</strong><p>Demo + silent local export: <b>0 AI keys</b> · Live generation: <b>1</b> · AI narration: <b>+1 separate key</b>.</p></div></div>
      <div className="credential-rows">
        {rows.map((row) => (
          <div className="credential-row" key={row.title}>
            <span className="credential-row-icon"><row.icon size={15} /></span>
            <div><strong>{row.title}</strong><p>{row.detail}</p></div>
            <span className={row.connected ? "credential-status connected" : "credential-status"}>{row.connected && <CheckCircle2 size={11} />}{row.status}</span>
          </div>
        ))}
      </div>
      <p className="credential-footnote">AI keys are private and stored only on the CreVid server. Supabase uses a public publishable key plus row-level security—never a service-role key. Account passwords go only to Supabase.</p>
    </section>
  );
}
