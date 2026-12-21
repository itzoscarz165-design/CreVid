import { CircleAlert, Cloud, ExternalLink, Info, Loader2, LogOut, Mail, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import type { CloudUser } from "../../shared/cloud.ts";
import { signInToCloud, signOutOfCloud, signUpForCloud } from "../lib/cloudSync.ts";
import type { PublicConfig, ToastMessage } from "../types.ts";
import { CredentialChecklist } from "./CredentialChecklist.tsx";
import { Modal } from "./Modal.tsx";

interface AccountModalProps {
  config: PublicConfig;
  user: CloudUser | null;
  projectCount: number;
  onUserChange: (user: CloudUser | null) => void;
  onSync: () => Promise<number>;
  onClose: () => void;
  notify: (text: string, type?: ToastMessage["type"]) => void;
}

type Status = { type: "success" | "error" | "info"; text: string } | null;

export function AccountModal({ config, user, projectCount, onUserChange, onSync, onClose, notify }: AccountModalProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"auth" | "sync" | "signout" | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const cloud = config.cloud;

  function showError(error: unknown) {
    setStatus({ type: "error", text: error instanceof Error ? error.message : "The cloud request failed. Local work is still available." });
  }

  async function authenticate(event: FormEvent) {
    event.preventDefault();
    setBusy("auth");
    setStatus(null);
    try {
      const authenticated = mode === "signin"
        ? await signInToCloud(cloud, email, password)
        : await signUpForCloud(cloud, email, password);
      onUserChange(authenticated);
      setPassword("");
      if (authenticated) {
        setStatus({ type: "success", text: `Signed in as ${authenticated.email}. Your library has not changed until you choose Sync now.` });
        notify("Supabase account connected");
      } else {
        setStatus({ type: "info", text: "Account created. If your Supabase project requires email confirmation, check your inbox and confirm before signing in. Confirmation behavior depends on your project settings." });
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(null);
    }
  }

  async function sync() {
    setBusy("sync");
    setStatus(null);
    try {
      const count = await onSync();
      setStatus({ type: "success", text: `Sync complete. Cloud and this browser now contain the same ${count} validated scene records; deletion history was merged too.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The cloud request failed";
      setStatus({ type: "error", text: `${message} Sync was not confirmed. Cloud writes are not atomic; verify both libraries and rerun Sync now.` });
    } finally {
      setBusy(null);
    }
  }

  async function signOut() {
    setBusy("signout");
    setStatus(null);
    try {
      await signOutOfCloud(cloud);
      onUserChange(null);
      setStatus({ type: "info", text: "Signed out. Projects already saved in this browser remain available locally." });
      notify("Signed out; local library retained", "info");
    } catch (error) {
      showError(error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal title="Account & cloud library" eyebrow="OPTIONAL SUPABASE SYNC" onClose={() => { if (!busy) onClose(); }} closeDisabled={Boolean(busy)} className="account-modal">
      <div className={`connection-hero ${user ? "live" : ""}`}>
        <span>{user ? <UserRound size={22} /> : <Cloud size={22} />}</span>
        <div>
          <strong>{user ? `Signed in · ${user.email}` : cloud.configured ? "Supabase is ready for your account" : "Local library active"}</strong>
          <p>{user ? `${projectCount} local scenes · Sync is manual and never runs in the background.` : "Create or use a Supabase account to synchronize scene JSON and deletion history. Videos and AI credentials are never uploaded."}</p>
        </div>
      </div>

      <CredentialChecklist config={config} cloudUser={user} />

      {!cloud.configured ? (
        <div className="cloud-setup">
          <h3>Configure the server first</h3>
          <ol>
            <li>Create a Supabase project, then run <code>supabase/schema.sql</code> in its SQL Editor.</li>
            <li>Set <code>SUPABASE_URL</code> and <code>SUPABASE_PUBLISHABLE_KEY</code> (or <code>SUPABASE_ANON_KEY</code>) in CreVid’s server <code>.env</code>, then restart.</li>
            <li>Use only the project origin and publishable/anon key. Never put a service-role or secret key in the browser.</li>
          </ol>
          {cloud.setupError && <div className="provider-status error" role="alert"><CircleAlert size={16} /><span>{cloud.setupError}</span></div>}
          <a href="https://supabase.com/dashboard/projects" target="_blank" rel="noreferrer noopener">Open Supabase Dashboard <ExternalLink size={12} /></a>
        </div>
      ) : user ? (
        <section className="cloud-session" aria-label="Cloud synchronization" data-busy={busy ? "true" : "false"}>
          <div className="cloud-sync-explainer"><RefreshCw size={17} /><div><strong>Merge this browser with your cloud library</strong><p>Newest edit wins. Deletion tombstones prevent removed scenes from returning; an exact edit/delete timestamp tie favors deletion. At most eight scenes and 200 tombstones are synchronized.</p></div></div>
          {status && <div className={`provider-status ${status.type}`} role={status.type === "error" ? "alert" : "status"}>{status.type === "error" ? <CircleAlert size={16} /> : <Info size={16} />}<span>{status.text}</span></div>}
          <div className="cloud-actions">
            <button className="primary-modal-button" onClick={() => void sync()} disabled={Boolean(busy)} data-autofocus>{busy === "sync" ? <Loader2 className="spin" size={15} /> : <RefreshCw size={15} />}{busy === "sync" ? "Synchronizing…" : "Sync now"}</button>
            <button className="secondary-modal-button" onClick={() => void signOut()} disabled={Boolean(busy)}>{busy === "signout" ? <Loader2 className="spin" size={15} /> : <LogOut size={15} />} Sign out</button>
          </div>
          <p className="library-note"><ShieldCheck size={13} /> Owner filters and Supabase RLS limit access to your user ID. Cloud writes are not atomic; after any error, verify both libraries and rerun sync.</p>
        </section>
      ) : (
        <form className="cloud-auth-form" onSubmit={(event) => void authenticate(event)} data-busy={busy ? "true" : "false"}>
          <div className="cloud-auth-tabs" role="group" aria-label="Account action">
            <button type="button" className={mode === "signin" ? "active" : ""} onClick={() => { setMode("signin"); setStatus(null); }} disabled={Boolean(busy)}>Sign in</button>
            <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => { setMode("signup"); setStatus(null); }} disabled={Boolean(busy)}>Create account</button>
          </div>
          <label className="provider-field" htmlFor="cloud-email"><span>Email</span><span className="cloud-input"><Mail size={14} /><input id="cloud-email" aria-label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required maxLength={254} disabled={Boolean(busy)} data-autofocus /></span></label>
          <label className="provider-field" htmlFor="cloud-password"><span>Password</span><input id="cloud-password" aria-label="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} required minLength={8} maxLength={256} disabled={Boolean(busy)} /><small>At least 8 characters. The password goes directly to Supabase and is never saved in a CreVid project.</small></label>
          {status && <div className={`provider-status ${status.type}`} role={status.type === "error" ? "alert" : "status"}>{status.type === "error" ? <CircleAlert size={16} /> : <Info size={16} />}<span>{status.text}</span></div>}
          <button className="primary-modal-button" type="submit" disabled={Boolean(busy)}>{busy === "auth" ? <Loader2 className="spin" size={15} /> : <Cloud size={15} />}{busy === "auth" ? "Contacting Supabase…" : mode === "signin" ? "Sign in to Supabase" : "Create Supabase account"}</button>
          <p className="library-note"><Info size={13} /> Email confirmation and password rules are controlled by your Supabase Auth project. Local demo, export, and saved scenes do not require an account.</p>
        </form>
      )}
    </Modal>
  );
}
