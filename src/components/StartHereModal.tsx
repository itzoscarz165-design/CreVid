import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Copy,
  ExternalLink,
  FileJson,
  KeyRound,
  LayoutGrid,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  GUIDE_FEATURES,
  GUIDE_FEATURE_GROUPS,
  GUIDE_REPOSITORY_URL,
  GUIDE_STARTER_PROMPT,
  TIKTOK_CAPTION,
} from "../../shared/guideContent.ts";
import type { GuideDestination } from "../../shared/guideContent.ts";
import { Modal } from "./Modal.tsx";

type GuideTab = "quick" | "features" | "tiktok" | "keys";

const TABS: { id: GuideTab; label: string; shortLabel: string; icon: LucideIcon }[] = [
  { id: "quick", label: "Quick start", shortLabel: "Start", icon: Rocket },
  { id: "features", label: "All features", shortLabel: "Features", icon: LayoutGrid },
  { id: "tiktok", label: "Export & TikTok", shortLabel: "TikTok", icon: Clapperboard },
  { id: "keys", label: "Keys & your data", shortLabel: "Keys & data", icon: KeyRound },
];

interface StartHereModalProps {
  onClose: () => void;
  onNavigate: (destination: GuideDestination) => void;
  onUseStarter: () => void;
}

function DestinationButton({ destination, label, onNavigate, secondary = false }: { destination: GuideDestination; label: string; onNavigate: (destination: GuideDestination) => void; secondary?: boolean }) {
  return <button type="button" className={secondary ? "secondary-modal-button" : "primary-modal-button"} onClick={() => onNavigate(destination)}>{label}<ArrowRight size={14} /></button>;
}

export function StartHereModal({ onClose, onNavigate, onUseStarter }: StartHereModalProps) {
  const [tab, setTab] = useState<GuideTab>("quick");
  const [query, setQuery] = useState("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [tab]);
  const filteredFeatures = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return GUIDE_FEATURES;
    return GUIDE_FEATURES.filter((feature) => {
      const group = GUIDE_FEATURE_GROUPS.find((item) => item.id === feature.group);
      return `${feature.title} ${feature.location} ${feature.description} ${feature.needs} ${feature.keywords} ${group?.title || ""}`.toLowerCase().includes(needle);
    });
  }, [query]);

  async function copyCaption() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(TIKTOK_CAPTION);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = TIKTOK_CAPTION;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand("copy");
        textarea.remove();
        if (!copied) throw new Error("Copy unavailable");
      }
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  }

  return (
    <Modal title="Start here" eyebrow="THE CREVID FIELD GUIDE · BEGIN WITH 0 KEYS" onClose={onClose} className="guide-modal">
      <div className="guide-layout">
        <nav className="guide-nav" aria-label="Guide sections">
          {TABS.map((item) => <button type="button" key={item.id} className={tab === item.id ? "active" : ""} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}><item.icon size={15} /><span><strong>{item.label}</strong><small>{item.id === "quick" ? "Make your first scene" : item.id === "features" ? `Search ${GUIDE_FEATURES.length} capabilities` : item.id === "tiktok" ? "Render, download, upload" : "Costs, storage, and safety"}</small></span></button>)}
          <a href={`${GUIDE_REPOSITORY_URL}/blob/main/docs/START_HERE.md`} target="_blank" rel="noreferrer"><BookOpen size={14} /><span>Open the written guide</span><ExternalLink size={11} /></a>
        </nav>

        <div className="guide-content" ref={contentRef}>
          {tab === "quick" && (
            <section aria-labelledby="guide-quick-title">
              <div className="guide-hero"><span><Sparkles size={23} /></span><div><p className="eyebrow">YOUR FIRST SCENE</p><h3 id="guide-quick-title">From idea to video—without setting up an API key.</h3><p>Demo generation, direction, quality review, captions, brands, variants, JSON, and silent video export are ready immediately.</p></div></div>
              <ol className="guide-steps">
                <li><span>1</span><div><strong>Load a prompt or write your own.</strong><p>Include the subject, duration, style, and aspect ratio. This known-good starter creates a 12-second landscape demo; add “9:16 vertical paper-cut” when you want a vertical short.</p><code>{GUIDE_STARTER_PROMPT}</code><button type="button" className="primary-modal-button" data-autofocus onClick={onUseStarter}>Use this starter prompt<ArrowRight size={14} /></button><small>The prompt is loaded, not sent. Review it and press Enter when ready.</small></div></li>
                <li><span>2</span><div><strong>Optionally choose Enhance.</strong><p>CreVid appends format, motion, composition, and ending direction. Compare the diff, edit the text, then choose Accept or Revert. Enhance does not generate or send anything.</p></div></li>
                <li><span>3</span><div><strong>Press Enter or Send message.</strong><p>Demo mode builds a deterministic local scene. Live mode uses only the scene provider you explicitly configured; provider failures are shown instead of silently switching to Demo.</p></div></li>
                <li><span>4</span><div><strong>Watch it and review Quality.</strong><p>Use the player to play, seek, and inspect beats. All six gates must pass. Select a quality issue to jump to its exact time and highlighted element, then re-run checks after changes.</p><DestinationButton destination="standards" label="What the six gates mean" onNavigate={onNavigate} secondary /></div></li>
                <li><span>5</span><div><strong>Make it yours with the director tools.</strong><p>Design captions, save a brand kit or bounded image logo, compare deterministic A/B/C variants, and preview safe-area guides. Guides never appear in the exported file.</p><div className="guide-button-row"><DestinationButton destination="captions" label="Captions" onNavigate={onNavigate} secondary /><DestinationButton destination="brands" label="Brand kits" onNavigate={onNavigate} secondary /><DestinationButton destination="variants" label="A/B variants" onNavigate={onNavigate} secondary /></div></div></li>
                <li><span>6</span><div><strong>Export, watch the result, then download.</strong><p>Open Export video, choose a preset or custom settings, and keep this tab visible while frames encode locally. Silent export needs no key. Watch the built-in result before downloading or uploading it anywhere.</p><DestinationButton destination="export" label="Open Export video" onNavigate={onNavigate} /></div></li>
              </ol>
              <div className="guide-next-card"><div><strong>Not sure what a button does?</strong><p>Search the complete feature directory. Every entry explains where it lives, what it does, and whether it needs a key.</p></div><button type="button" className="secondary-modal-button" onClick={() => setTab("features")}>Browse all {GUIDE_FEATURES.length} features<ArrowRight size={14} /></button></div>
            </section>
          )}

          {tab === "features" && (
            <section aria-labelledby="guide-features-title">
              <div className="guide-section-heading"><div><p className="eyebrow">THE COMPLETE MAP</p><h3 id="guide-features-title">What every feature does</h3><p>Search by a tool, task, platform, or key requirement. Action buttons open the real control.</p></div><span>{filteredFeatures.length}/{GUIDE_FEATURES.length}</span></div>
              <label className="guide-search"><Search size={16} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search features—try captions, TikTok, logos, keys…" aria-label="Search all features" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear feature search">Clear</button>}</label>
              {filteredFeatures.length === 0 && <div className="guide-empty"><Search size={22} /><strong>No matching feature</strong><p>Try a broader word such as “export”, “brand”, or “player”, or clear the search.</p></div>}
              {GUIDE_FEATURE_GROUPS.map((group) => {
                const features = filteredFeatures.filter((feature) => feature.group === group.id);
                if (!features.length) return null;
                return <section className="guide-feature-group" key={group.id} aria-labelledby={`guide-group-${group.id}`}><div className="guide-group-heading"><h4 id={`guide-group-${group.id}`}>{group.title}</h4><span>{features.length}</span></div><p>{group.description}</p><div className="guide-feature-grid">{features.map((feature) => <article className="guide-feature-card" key={feature.id}><div className="guide-feature-title"><h5>{feature.title}</h5><span>{feature.needs}</span></div><strong className="guide-feature-location">{feature.location}</strong><p>{feature.description}</p>{feature.destination && feature.action && <button type="button" className="text-button" onClick={() => onNavigate(feature.destination!)}>{feature.action}<ArrowRight size={12} /></button>}</article>)}</div></section>;
              })}
            </section>
          )}

          {tab === "tiktok" && (
            <section aria-labelledby="guide-tiktok-title">
              <div className="guide-section-heading"><div><p className="eyebrow">LOCAL RENDER · MANUAL PUBLISH</p><h3 id="guide-tiktok-title">From scene to TikTok upload</h3><p>CreVid creates and downloads the video. It does not connect to, post to, or schedule TikTok.</p></div><Clapperboard size={25} /></div>
              <ol className="guide-steps compact">
                <li><span>1</span><div><strong>Author for vertical when possible.</strong><p>Choose a vertical welcome card or include “9:16 vertical TikTok” in the prompt. A landscape scene can be converted in a batch, but it is uniformly letterboxed—not intelligently cropped.</p></div></li>
                <li><span>2</span><div><strong>Preview captions and the TikTok safe-area guide.</strong><p>Use Caption designer and the player’s guide menu. The guide approximates interface space and is preview-only. Watch the actual exported frames because platform interfaces change.</p><DestinationButton destination="captions" label="Open Caption designer" onNavigate={onNavigate} secondary /></div></li>
                <li><span>3</span><div><strong>Choose Export, then Platform preset, then TikTok.</strong><p>CreVid’s preset selects 9:16, 1080 × 1920, 30 fps, 8 Mbps, and MP4 when this browser supports it. For TikTok, use MP4; if MP4 is unavailable, try a current Chromium browser rather than assuming WebM will be accepted.</p><DestinationButton destination="export" label="Open Export video" onNavigate={onNavigate} /></div></li>
                <li><span>4</span><div><strong>Review the encoded file before downloading.</strong><p>Play the entire built-in preview. Check the opening hook, caption readability, safe composition, ending, duration, dimensions, and whether it is silent or contains disclosed AI narration. Keep the tab visible during encoding.</p></div></li>
                <li><span>5</span><div><strong>Upload the downloaded file in TikTok yourself.</strong><p>Add your caption and sounds, review TikTok’s current upload/AI-disclosure rules and your music rights, then inspect TikTok’s preview before choosing Post. No TikTok credential is requested or stored by CreVid.</p></div></li>
              </ol>
              <div className="guide-caption-card"><div><strong>Attribution caption you can copy</strong><p>Accurate about the MIT license and possible third-party costs.</p></div><pre>{TIKTOK_CAPTION}</pre><button type="button" className="secondary-modal-button" onClick={() => void copyCaption()}>{copyStatus === "copied" ? <CheckCircle2 size={14} /> : <Copy size={14} />}{copyStatus === "copied" ? "Caption copied" : "Copy TikTok caption"}</button>{copyStatus === "error" && <p className="guide-copy-error" role="alert">Clipboard access was unavailable. Select the caption text and copy it manually.</p>}</div>
              <div className="guide-reality-grid"><div><ShieldCheck size={16} /><strong>Free & open source</strong><p>CreVid is MIT-licensed. Local tools need no AI key; some scene providers offer free tiers or trials, while optional providers can have separate fees, quotas, and terms.</p></div><div><FileJson size={16} /><strong>Know the output</strong><p>Videos are silent unless you configure narration. CreVid has no music/SFX asset pipeline and does not auto-post.</p></div></div>
              <a className="guide-doc-link" href={`${GUIDE_REPOSITORY_URL}/blob/main/docs/tiktok.md`} target="_blank" rel="noreferrer">Open the full TikTok workflow and pre-post checklist<ExternalLink size={12} /></a>
            </section>
          )}

          {tab === "keys" && (
            <section aria-labelledby="guide-keys-title">
              <div className="guide-section-heading"><div><p className="eyebrow">CLEAR COSTS · CLEAR STORAGE</p><h3 id="guide-keys-title">What needs a key—and where your work goes</h3><p>Start with Demo. Add only the optional connection you actually need.</p></div><KeyRound size={25} /></div>
              <div className="guide-key-grid">
                <article><CheckCircle2 size={17} /><div><h4>Demo, directing & silent export</h4><strong>0 keys · no provider charge</strong><p>Prompts, demo scenes, enhancements, captions, brands, variants, quality review, JSON, and silent local video rendering work without an account.</p></div></article>
                <article><Sparkles size={17} /><div><h4>Live scene generation</h4><strong>1 chat/text + JSON key · local Ollama can be keyless</strong><p>Your prompt and allowed history go to the selected scene provider. Local/free options are listed first; confirm exact model access, free-quota eligibility, and spending limits. Tests and generation can consume quota or cost money.</p><DestinationButton destination="connection" label="Scene AI setup" onNavigate={onNavigate} secondary /></div></article>
                <article><Clapperboard size={17} /><div><h4>AI narration</h4><strong>+1 separate speech/TTS key · keyless loopback option</strong><p>Free-tier-eligible Gemini is listed first and paid options are labeled. Only approved beat captions go to the narration provider; quotas and charges vary. A scene key does not automatically include speech access. Silent export remains free of AI requests.</p><DestinationButton destination="narration" label="Narration setup" onNavigate={onNavigate} secondary /></div></article>
                <article><FileJson size={17} /><div><h4>Account & cloud library</h4><strong>Optional Supabase + your account</strong><p>The server needs a project URL and publishable/anon key—never a service-role key. Manual sync handles scene projects/tombstones, not videos or AI keys.</p><DestinationButton destination="account" label="Account & cloud" onNavigate={onNavigate} secondary /></div></article>
              </div>
              <div className="guide-data-card"><h4>Where your work lives</h4><ul><li><strong>This browser:</strong> up to eight local projects, unsent drafts, brand kits, UI choices, and Settings. Clearing site data or changing browser profile/origin can make them appear missing.</li><li><strong>The CreVid server:</strong> optional UI-saved provider configuration in Git-ignored <code>.crevid/</code> files. Keys are not returned to the browser or committed to Git; local files are not encrypted at rest.</li><li><strong>Your downloads:</strong> exported videos and JSON are not automatically added to the scene library. Keep your own backups.</li><li><strong>Optional Supabase:</strong> manual scene-project sync only. It is not an atomic backup and never stores your videos or provider keys.</li></ul><DestinationButton destination="library" label="Open Scene library" onNavigate={onNavigate} secondary /></div>
              <div className="guide-production-note"><ShieldCheck size={17} /><div><strong>Running it for other people?</strong><p>The local host/origin guards are not public multi-user authentication. Use HTTPS and add authentication, rate limiting, spending controls, backups, and a security review before public deployment.</p><a href={`${GUIDE_REPOSITORY_URL}/blob/main/docs/production.md`} target="_blank" rel="noreferrer">Read the production runbook<ExternalLink size={12} /></a></div></div>
              <div className="guide-license"><span>MIT Licensed · Free & open source</span><a href={GUIDE_REPOSITORY_URL} target="_blank" rel="noreferrer">View CreVid on GitHub<ExternalLink size={12} /></a><a href={`${GUIDE_REPOSITORY_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">Read the license<ExternalLink size={12} /></a></div>
            </section>
          )}
        </div>
      </div>
    </Modal>
  );
}
