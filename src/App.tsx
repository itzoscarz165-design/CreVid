import {
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  CircleHelp,
  Clapperboard,
  Cloud,
  Download,
  FileJson,
  FolderOpen,
  GitCompareArrows,
  Info,
  Keyboard,
  KeyRound,
  Lightbulb,
  Maximize2,
  MessageSquarePlus,
  Mic2,
  Minimize2,
  MonitorPlay,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Rocket,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Type,
  WandSparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { QualityPanel } from "./components/QualityPanel.tsx";
import { PromptDiff } from "./components/PromptDiff.tsx";
import { CaptionDesignerModal } from "./components/CaptionDesignerModal.tsx";
import { BrandKitsModal } from "./components/BrandKitsModal.tsx";
import { VariantsModal } from "./components/VariantsModal.tsx";
import { ApiKeysModal } from "./components/ApiKeysModal.tsx";
import { AccountModal } from "./components/AccountModal.tsx";
import { ConnectionModal } from "./components/ConnectionModal.tsx";
import { NarrationModal } from "./components/NarrationModal.tsx";
import { ExportModal } from "./components/ExportModal.tsx";
import { Modal } from "./components/Modal.tsx";
import { ScenePlayer } from "./components/ScenePlayer.tsx";
import type { SceneInspection } from "./components/ScenePlayer.tsx";
import { SettingsTab } from "./components/SettingsTab.tsx";
import { StartHereModal } from "./components/StartHereModal.tsx";
import { downloadScene, readProjects, readProjectTombstones, upsertProject, writeProjects, writeProjectTombstones } from "./lib/projects.ts";
import { onCloudAuthStateChange, syncCloudLibrary } from "./lib/cloudSync.ts";
import { createDemoScene } from "../shared/demo.ts";
import { GUIDE_STARTER_PROMPT } from "../shared/guideContent.ts";
import type { GuideDestination } from "../shared/guideContent.ts";
import { reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import { enhanceMotionPrompt, isEnhancedPrompt, MAX_PROMPT_LENGTH } from "../shared/prompt.ts";
import { EMPTY_NARRATION_CONFIG } from "../shared/narration.ts";
import { EMPTY_CLOUD_CONFIG } from "../shared/cloud.ts";
import { DEFAULT_PROVIDER_ID, getProviderPreset } from "../shared/providers.ts";
import type { CloudUser } from "../shared/cloud.ts";
import type { ChatMessage, ChatResponse, QualityIssue, QualityReport, Scene } from "../shared/scene.ts";
import type { Project, ProjectTombstone, PublicConfig, ToastMessage } from "./types.ts";
import "./styles.css";

const WELCOME_PROMPT = "Create a 12-second animation about CreVid Studio";
const DEFAULT_PROVIDER = getProviderPreset(DEFAULT_PROVIDER_ID);
const GENERATION_STEPS = ["Reading your direction", "Adding motion intent", "Storyboarding the beats", "Choreographing motion", "Running six quality gates"];
const SUGGESTIONS = [
  { icon: Rocket, title: "Launch a product", subtitle: "Bold, paced, conversion-ready", prompt: "Create a 12-second product launch for a creative app" },
  { icon: Lightbulb, title: "Explain an idea", subtitle: "Turn complexity into clarity", prompt: "Explain how ideas become motion in three simple steps" },
  { icon: Clapperboard, title: "Paper-cut short", subtitle: "Vertical, layered, hand-cut", prompt: "Make a 20-second paper-cut short about starting something new" },
  { icon: WandSparkles, title: "Paper puppet", subtitle: "Jointed characters · camera moves", prompt: "Create a 36-second landscape paper puppet about a fox crossing a wall" },
  { icon: MonitorPlay, title: "Puppet vertical", subtitle: "9:16 · paper 2D TikTok", prompt: "Create a 36-second vertical paper puppet TikTok about a fox crossing a wall" },
  { icon: Type, title: "Create a title ident", subtitle: "Make a memorable opening frame", prompt: "Animate a bold title ident for CreVid" },
];

const STANDARDS = [
  { title: "Timeline", text: "Format-specific runtimes, exact beat math, no keyframe overruns or unfinished endings." },
  { title: "Safe composition", text: "Stage- and camera-safe frames, readable hierarchy, and no colliding text at sampled frames." },
  { title: "Purposeful motion", text: "Visible openings, intentional easing, movement in every beat, and no dead holds." },
  { title: "Legibility", text: "Type at 28px or larger, concise copy, and text contrast of at least 4.5:1." },
  { title: "Narration & captions", text: "Useful caption copy for every beat, with a clear beginning, development, and resolution." },
  { title: "Render budget", text: "Format-specific vector element, path, keyframe, and joint-depth budgets." },
];

type ModalName = "palette" | "guide" | "standards" | "shortcuts" | "api-keys" | "connection" | "narration" | "account" | "library" | "export" | "captions" | "brands" | "variants" | null;
type WorkspacePanel = "studio" | "settings";
type CommandAction = { id: string; label: string; hint: string; icon: typeof Plus; run: () => void };

const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const message = (role: ChatMessage["role"], content: string, error = false): ChatMessage => ({
  id: uid(),
  role,
  content,
  createdAt: new Date().toISOString(),
  error,
});

interface WorkspaceSnapshot {
  scene: Scene;
  quality: QualityReport;
  messages: ChatMessage[];
  input: string;
}

function createWorkspaceSnapshot(): WorkspaceSnapshot {
  const scene = createDemoScene(WELCOME_PROMPT);
  return { scene, quality: reviewScene(scene), messages: [], input: "" };
}

function readUiPreference(key: string, fallback = false): boolean {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value === "true";
  } catch {
    return fallback;
  }
}

function writeUiPreference(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // The controls still work for this session when browser storage is unavailable.
  }
}

export default function App() {
  const [config, setConfig] = useState<PublicConfig>({
    mode: "demo",
    model: null,
    provider: null,
    providerName: null,
    baseURL: null,
    keySource: null,
    keyConfigured: false,
    keyRequired: true,
    apiStyle: DEFAULT_PROVIDER.apiStyle,
    authStyle: DEFAULT_PROVIDER.authStyle,
    tokenField: DEFAULT_PROVIDER.tokenField,
    responseFormat: DEFAULT_PROVIDER.responseFormat,
    temperatureMode: DEFAULT_PROVIDER.temperatureMode,
    reasoningEffort: DEFAULT_PROVIDER.reasoningEffort,
    rules: "crevid-motion-standard-v2",
    qualityGates: 6,
    narration: { ...EMPTY_NARRATION_CONFIG },
    cloud: { ...EMPTY_CLOUD_CONFIG },
  });
  const [projects, setProjects] = useState<Project[]>(() => readProjects());
  const [tombstones, setTombstones] = useState<ProjectTombstone[]>(() => readProjectTombstones());
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [scene, setScene] = useState<Scene>(() => createDemoScene(WELCOME_PROMPT));
  const [quality, setQuality] = useState<QualityReport>(() => reviewScene(createDemoScene(WELCOME_PROMPT)));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [promptOriginal, setPromptOriginal] = useState<string | null>(null);
  const [inspection, setInspection] = useState<SceneInspection | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState(0);
  const [qualityChecking, setQualityChecking] = useState(false);
  const [modal, setModal] = useState<ModalName>(null);
  const [activePanel, setActivePanel] = useState<WorkspacePanel>("studio");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => readUiPreference("crevid:ui:sidebar-collapsed"));
  const [workspaceCollapsed, setWorkspaceCollapsed] = useState(() => readUiPreference("crevid:ui:workspace-collapsed"));
  const [canvasExpanded, setCanvasExpanded] = useState(() => readUiPreference("crevid:ui:canvas-expanded") && !readUiPreference("crevid:ui:workspace-collapsed"));
  const [canvasMinimized, setCanvasMinimized] = useState(() => readUiPreference("crevid:ui:canvas-minimized") && !readUiPreference("crevid:ui:canvas-expanded") && !readUiPreference("crevid:ui:workspace-collapsed"));
  const [historyOpen, setHistoryOpen] = useState(() => readUiPreference("crevid:ui:history-open", true));
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const generationTimerRef = useRef<number | null>(null);
  const generationIdRef = useRef(0);
  const generatingRef = useRef(false);
  const generatingWorkspaceRef = useRef<string | null>(null);
  const qualityCheckingRef = useRef(false);
  const qualityWorkspaceRef = useRef<string | null>(null);
  const qualityRequestRef = useRef(0);
  const draftRef = useRef<WorkspaceSnapshot | null>(null);
  const inputDraftsRef = useRef<Map<string, string>>(new Map());

  const currentProject = projects.find((project) => project.id === currentProjectId);

  function notify(text: string, type: ToastMessage["type"] = "success") {
    setToast({ id: Date.now(), message: text, type });
  }

  function openModal(name: Exclude<ModalName, null>) {
    if (name === "palette") {
      setPaletteQuery("");
      setPaletteIndex(0);
    }
    setModal(name);
  }

  function openSettings() {
    setModal(null);
    setActivePanel("settings");
  }

  function openGuideDestination(destination: GuideDestination) {
    if (destination === "composer") {
      focusComposer();
      return;
    }
    if (destination === "settings") {
      openSettings();
      return;
    }
    openModal(destination);
  }

  function useGuideStarter() {
    if (generatingRef.current) {
      notify("Stop or wait for this generation before loading another prompt", "info");
      return;
    }
    setInput(GUIDE_STARTER_PROMPT);
    setPromptOriginal(null);
    focusComposer();
    notify("Starter prompt loaded · review it, then press Enter to generate", "info");
  }

  function workspaceBusyBlocksSwitch(targetProjectId: string | null) {
    const generatingElsewhere = generatingRef.current && generatingWorkspaceRef.current !== targetProjectId;
    const checkingElsewhere = qualityCheckingRef.current && qualityWorkspaceRef.current !== targetProjectId;
    if (!generatingElsewhere && !checkingElsewhere) return false;
    notify("Stop or wait for this chat’s generation or quality check before switching workspaces", "info");
    return true;
  }

  function rememberInput() {
    inputDraftsRef.current.set(currentProjectId ?? "draft", input);
  }

  function cacheDraft() {
    if (!currentProjectId) draftRef.current = { scene, quality, messages, input };
  }

  function resetWorkspace(notifyUser = true) {
    setActivePanel("studio");
    const next = createWorkspaceSnapshot();
    generationIdRef.current += 1;
    qualityRequestRef.current += 1;
    abortRef.current?.abort();
    if (generationTimerRef.current) window.clearInterval(generationTimerRef.current);
    generationTimerRef.current = null;
    abortRef.current = null;
    generatingRef.current = false;
    generatingWorkspaceRef.current = null;
    qualityCheckingRef.current = false;
    qualityWorkspaceRef.current = null;
    draftRef.current = null;
    inputDraftsRef.current.delete("draft");
    setScene(next.scene);
    setQuality(next.quality);
    setMessages(next.messages);
    setCurrentProjectId(null);
    setInput(next.input);
    setPromptOriginal(null);
    setInspection(null);
    setGenerating(false);
    setQualityChecking(false);
    setModal(null);
    if (notifyUser) notify("New motion workspace ready", "info");
  }

  function openDraftWorkspace(openExport = false) {
    if (workspaceBusyBlocksSwitch(null)) return;
    setActivePanel("studio");
    if (!currentProjectId) {
      setModal(openExport ? "export" : null);
      return;
    }
    rememberInput();
    const next = draftRef.current ?? createWorkspaceSnapshot();
    draftRef.current = next;
    setCurrentProjectId(null);
    setScene(next.scene);
    setQuality(next.quality);
    setMessages(next.messages);
    setInput(next.input);
    setPromptOriginal(null);
    setInspection(null);
    setModal(openExport ? "export" : null);
  }

  function focusComposer() {
    setModal(null);
    setActivePanel("studio");
    setCanvasExpanded(false);
    window.setTimeout(() => composerRef.current?.focus(), 60);
  }

  function minimizeCanvas() {
    setCanvasMinimized(true);
    setCanvasExpanded(false);
    setWorkspaceCollapsed(false);
  }

  function restoreCanvas() {
    setCanvasMinimized(false);
    setCanvasExpanded(false);
    setWorkspaceCollapsed(false);
  }

  function toggleCanvasExpanded() {
    setCanvasExpanded((value) => !value);
    setCanvasMinimized(false);
    setWorkspaceCollapsed(false);
  }

  function loadProject(project: Project, openExport = false) {
    if (workspaceBusyBlocksSwitch(project.id)) return;
    setActivePanel("studio");
    if (currentProjectId === project.id) {
      setModal(openExport ? "export" : null);
      return;
    }
    rememberInput();
    cacheDraft();
    setCurrentProjectId(project.id);
    setScene(project.scene);
    setQuality(reviewScene(project.scene));
    setMessages(project.messages);
    setInput(inputDraftsRef.current.get(project.id) ?? "");
    setPromptOriginal(null);
    setInspection(null);
    setModal(openExport ? "export" : null);
    if (!openExport) notify(`Opened “${project.title}”`, "info");
  }

  function deleteProject(id: string) {
    const next = projects.filter((project) => project.id !== id);
    const nextTombstones = [...tombstones.filter((item) => item.id !== id), { id, deletedAt: new Date().toISOString() }]
      .sort((left, right) => Date.parse(right.deletedAt) - Date.parse(left.deletedAt) || left.id.localeCompare(right.id))
      .slice(0, 200);
    const projectsSaved = writeProjects(next);
    const tombstonesSaved = writeProjectTombstones(nextTombstones);
    setProjects(next);
    setTombstones(nextTombstones);
    if (currentProjectId === id) resetWorkspace(false);
    if (!projectsSaved || !tombstonesSaved) {
      notify("Scene removed for this tab, but browser storage could not save the deletion", "error");
    } else {
      notify(cloudUser ? "Scene removed locally · Sync to share the deletion" : "Scene removed from this browser", "info");
    }
  }

  async function synchronizeLibrary(): Promise<number> {
    const plan = await syncCloudLibrary(config.cloud, projects, tombstones);
    // The adapter resolves only after all requested cloud writes finish. Persist the exact merged plan locally.
    const projectsSaved = writeProjects(plan.projects);
    const tombstonesSaved = writeProjectTombstones(plan.tombstones);
    setProjects(plan.projects);
    setTombstones(plan.tombstones);
    if (!projectsSaved || !tombstonesSaved) {
      throw new Error("Cloud requests finished, but browser storage could not save the complete merged library. This tab shows the merged state; a reload may restore older data. Free storage and rerun sync.");
    }
    if (currentProjectId && !plan.projects.some((project) => project.id === currentProjectId)) {
      resetWorkspace(false);
      notify("Cloud sync complete · Open scene removed; workspace reset", "info");
    } else {
      notify("Cloud library synchronized");
    }
    return plan.projects.length;
  }

  function exportCurrent() {
    downloadScene({ title: scene.title, scene, quality });
    notify("Scene JSON and quality report exported");
  }

  function applyScene(candidate: Scene): boolean {
    const parsed = sceneSchema.safeParse(candidate);
    if (!parsed.success) {
      notify("The edited scene did not pass schema validation", "error");
      return false;
    }
    const report = reviewScene(parsed.data);
    if (report.status !== "passed") {
      notify(report.checks.find((check) => check.status === "fail")?.detail || "The edited scene needs quality attention", "error");
      return false;
    }
    if (currentProject) {
      const project: Project = {
        ...currentProject,
        title: parsed.data.title,
        scene: parsed.data,
        quality: report,
        updatedAt: new Date().toISOString(),
      };
      const nextProjects = upsertProject(projects, project);
      if (!writeProjects(nextProjects)) {
        notify("Browser storage could not save the edit; the current scene was left unchanged", "error");
        return false;
      }
      setProjects(nextProjects);
    } else {
      draftRef.current = { scene: parsed.data, quality: report, messages, input };
    }
    setScene(parsed.data);
    setQuality(report);
    setInspection(null);
    return true;
  }

  function inspectIssue(issue: QualityIssue) {
    setInspection({ issue, nonce: Date.now() });
    setCanvasMinimized(false);
    setWorkspaceCollapsed(false);
    window.setTimeout(() => document.getElementById("crevid-workspace-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }

  async function runQuality() {
    if (qualityCheckingRef.current || generatingRef.current) return;
    const requestId = ++qualityRequestRef.current;
    qualityCheckingRef.current = true;
    qualityWorkspaceRef.current = currentProjectId;
    setQualityChecking(true);
    try {
      const response = await fetch("/api/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene }),
      });
      const data = (await response.json()) as { quality?: QualityReport; error?: string };
      if (requestId !== qualityRequestRef.current) return;
      if (!data.quality) throw new Error(data.error || "Quality review failed");
      setQuality(data.quality);
      notify(
        data.quality.status === "passed" ? `All ${data.quality.checks.length} quality gates passed` : "Quality issues need attention",
        data.quality.status === "passed" ? "success" : "error",
      );
    } catch (error) {
      if (requestId === qualityRequestRef.current) notify(error instanceof Error ? error.message : "Quality review failed", "error");
    } finally {
      if (requestId === qualityRequestRef.current) {
        qualityCheckingRef.current = false;
        qualityWorkspaceRef.current = null;
        setQualityChecking(false);
      }
    }
  }

  function enhancePrompt() {
    const content = input.trim();
    if (content.length < 2 || generatingRef.current) return;
    const enhanced = enhanceMotionPrompt(content);
    if (enhanced === content) {
      notify(
        isEnhancedPrompt(content) ? "Motion direction is already included in this prompt" : `Prompts are limited to ${MAX_PROMPT_LENGTH.toLocaleString("en-US")} characters`,
        "info",
      );
      return;
    }
    setPromptOriginal(content);
    setInput(enhanced);
    notify("Motion direction added · compare, accept, or revert");
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  async function sendMessage(promptOverride?: string) {
    const content = (promptOverride ?? input).trim();
    if (content.length < 2 || generatingRef.current) return;
    setPromptOriginal(null);
    setInspection(null);
    generatingRef.current = true;
    generatingWorkspaceRef.current = currentProjectId;
    qualityRequestRef.current += 1;
    qualityCheckingRef.current = false;
    qualityWorkspaceRef.current = null;
    const userMessage = message("user", content);
    const previousMessages = messages;
    setMessages((current) => [...current, userMessage]);
    setInput("");
    setGenerating(true);
    setQualityChecking(false);
    setGenerationStep(0);
    const generationId = ++generationIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    generationTimerRef.current = window.setInterval(() => {
      setGenerationStep((step) => Math.min(step + 1, GENERATION_STEPS.length - 1));
    }, 750);

    try {
      const [response] = await Promise.all([
        fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: content,
            history: previousMessages.filter((item) => !item.error).slice(-6).map(({ role, content: text }) => ({ role, content: text })),
          }),
          signal: controller.signal,
        }),
        new Promise((resolve) => window.setTimeout(resolve, 900)),
      ]);
      if (generationId !== generationIdRef.current) return;
      const data = (await response.json()) as Partial<ChatResponse> & { error?: string };
      if (!response.ok) throw new Error(data.error || "CreVid could not generate this scene");
      if (!data.scene || !data.reply) throw new Error("The server returned an incomplete scene");
      const parsed = sceneSchema.safeParse(data.scene);
      if (!parsed.success) throw new Error("The scene format did not pass validation");
      const report = reviewScene(parsed.data);
      if (report.status !== "passed") throw new Error("The scene did not pass all six quality gates");

      const assistantMessage = message("assistant", data.reply);
      const nextMessages = [...previousMessages, userMessage, assistantMessage];
      const project: Project = {
        id: currentProjectId ?? uid(),
        title: parsed.data.title,
        prompt: content,
        scene: parsed.data,
        quality: report,
        messages: nextMessages,
        mode: data.mode === "live" ? "live" : "demo",
        updatedAt: new Date().toISOString(),
      };
      const nextProjects = upsertProject(projects, project);
      setProjects(nextProjects);
      writeProjects(nextProjects);
      if (!currentProjectId) {
        draftRef.current = null;
        inputDraftsRef.current.delete("draft");
      }
      inputDraftsRef.current.set(project.id, "");
      setCurrentProjectId(project.id);
      setScene(parsed.data);
      setQuality(report);
      setMessages(nextMessages);
      notify(`Scene ready · ${report.score}/100 quality`);
    } catch (error) {
      if (generationId !== generationIdRef.current) return;
      const stopped = error instanceof DOMException && error.name === "AbortError";
      const text = stopped
        ? "Generation stopped. Your previous scene is still here."
        : error instanceof Error ? error.message : "Something went wrong. Please try again.";
      setMessages((current) => [...current, message("assistant", text, !stopped)]);
      notify(stopped ? "Generation stopped" : text, stopped ? "info" : "error");
    } finally {
      if (generationId === generationIdRef.current) {
        if (generationTimerRef.current) window.clearInterval(generationTimerRef.current);
        generationTimerRef.current = null;
        abortRef.current = null;
        generatingRef.current = false;
        generatingWorkspaceRef.current = null;
        setGenerating(false);
      }
    }
  }

  const actions: CommandAction[] = [
    { id: "new", label: "New animation", hint: "Start with a clean chat", icon: Plus, run: resetWorkspace },
    { id: "focus", label: "Focus message composer", hint: "Describe your next scene", icon: MessageSquarePlus, run: focusComposer },
    { id: "guide", label: "Start here — feature guide", hint: "Quick start, every feature, TikTok export, keys, and storage", icon: CircleHelp, run: () => openModal("guide") },
    { id: "settings", label: "Open settings", hint: "Director, playback, accessibility, and export defaults", icon: Settings2, run: openSettings },
    { id: "quality", label: "Re-run quality control", hint: "Validate the current scene on the server", icon: ShieldCheck, run: () => { setModal(null); void runQuality(); } },
    { id: "captions", label: "Design captions", hint: "Font, size, position, background, and word highlighting", icon: Type, run: () => openModal("captions") },
    { id: "brands", label: "Open brand kits", hint: "Reusable palette, typography, captions, and motion", icon: Palette, run: () => openModal("brands") },
    { id: "variants", label: "Compare creative variants", hint: "Deterministic A/B/C interpretations with no API request", icon: GitCompareArrows, run: () => openModal("variants") },
    { id: "export-video", label: "Export video", hint: "Render a local MP4 or WebM with optional captions", icon: Download, run: () => openModal("export") },
    { id: "export", label: "Export scene JSON", hint: "Include the scene and quality report", icon: FileJson, run: () => { setModal(null); exportCurrent(); } },
    { id: "library", label: "Open scene library", hint: `${projects.length} saved in this browser`, icon: FolderOpen, run: () => openModal("library") },
    { id: "standards", label: "Review quality standards", hint: "See all six enforced gates", icon: CheckCircle2, run: () => openModal("standards") },
    { id: "shortcuts", label: "Keyboard shortcuts", hint: "Player and workspace controls", icon: Keyboard, run: () => openModal("shortcuts") },
    { id: "api-keys", label: "API keys & connections", hint: "Scene: chat/text + JSON key · Narration: separate speech/TTS key", icon: KeyRound, run: () => openModal("api-keys") },
    { id: "connection", label: "AI connection settings", hint: "Scene generation: connect a chat/text model with JSON output", icon: Settings2, run: () => openModal("connection") },
    { id: "narration", label: "AI narration settings", hint: "Narration: connect a separate speech model that returns audio", icon: Mic2, run: () => openModal("narration") },
    { id: "account", label: "Account & cloud library", hint: cloudUser ? `Signed in as ${cloudUser.email}` : "Optional Supabase sign-in and manual synchronization", icon: Cloud, run: () => openModal("account") },
  ];

  const filteredActions = actions.filter((action) =>
    `${action.label} ${action.hint}`.toLowerCase().includes(paletteQuery.toLowerCase()),
  );

  useEffect(() => {
    fetch("/api/config")
      .then((response) => response.json() as Promise<PublicConfig>)
      .then(setConfig)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    writeUiPreference("crevid:ui:sidebar-collapsed", sidebarCollapsed);
    writeUiPreference("crevid:ui:workspace-collapsed", workspaceCollapsed);
    writeUiPreference("crevid:ui:canvas-expanded", canvasExpanded);
    writeUiPreference("crevid:ui:canvas-minimized", canvasMinimized);
    writeUiPreference("crevid:ui:history-open", historyOpen);
  }, [sidebarCollapsed, workspaceCollapsed, canvasExpanded, canvasMinimized, historyOpen]);

  useEffect(() => {
    if (!config.cloud.configured) {
      setCloudUser(null);
      return;
    }
    let active = true;
    setCloudUser(null);
    // Supabase emits INITIAL_SESSION after recovering storage, then subsequent auth events.
    // A single subscription avoids racing a separate getSession() against that initial event.
    const unsubscribe = onCloudAuthStateChange(config.cloud, (user) => { if (active) setCloudUser(user); });
    return () => { active = false; unsubscribe(); };
  }, [config.cloud.configured, config.cloud.url, config.cloud.publishableKey]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setModal((current) => current === "palette" ? null : "palette");
        setPaletteQuery("");
        setPaletteIndex(0);
      } else if (event.key === "Escape" && !document.querySelector(".provider-form[data-busy='true'], .narration-form[data-busy='true'], .export-form[data-busy='true'], .account-modal [data-busy='true']")) {
        setModal(null);
      } else if (event.key === "?" && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement) && !(event.target instanceof HTMLSelectElement)) {
        event.preventDefault();
        openModal("shortcuts");
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, generating, generationStep, currentProjectId]);

  useEffect(() => {
    const composer = composerRef.current;
    if (composer) {
      composer.style.height = "auto";
      composer.style.height = `${Math.min(composer.scrollHeight, 132)}px`;
    }
  }, [input, currentProjectId]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => () => {
    if (generationTimerRef.current) window.clearInterval(generationTimerRef.current);
    abortRef.current?.abort();
  }, []);

  useEffect(() => setPaletteIndex(0), [paletteQuery]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void sendMessage();
  }

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${workspaceCollapsed ? "workspace-collapsed" : ""} ${canvasExpanded ? "canvas-expanded" : ""} ${canvasMinimized ? "canvas-minimized" : ""}`}>
      <aside className="sidebar" id="crevid-sidebar">
        <div className="sidebar-header">
          <button className="brand-button" onClick={() => resetWorkspace()} aria-label="CreVid Studio home" title="CreVid Studio home">
            <img src="/assets/crevid-logo.png" alt="CreVid Studio" />
          </button>
          <button
            className="icon-button sidebar-toggle"
            onClick={() => setSidebarCollapsed((value) => !value)}
            aria-label={sidebarCollapsed ? "Expand left sidebar" : "Minimize left sidebar"}
            aria-expanded={!sidebarCollapsed}
            aria-controls="crevid-sidebar"
            title={sidebarCollapsed ? "Expand left sidebar" : "Minimize left sidebar"}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>
        <button className="new-scene-button" onClick={() => resetWorkspace()} title="New animation">
          <Plus size={17} /><span>New animation</span><span className="new-button-spark">✦</span>
        </button>
        <nav className="sidebar-nav" aria-label="Workspace">
          <div className="nav-label">WORKSPACE</div>
          <button className={`nav-item ${activePanel === "studio" ? "active" : ""}`} onClick={focusComposer} title="Motion chat" aria-current={activePanel === "studio" ? "page" : undefined}><MessageSquarePlus size={17} /><span>Motion chat</span>{activePanel === "studio" && <span className="active-dot" />}</button>
          <button className="nav-item start-here-nav" onClick={() => openModal("guide")} title="Start here — feature guide"><CircleHelp size={17} /><span>Start here</span><ChevronRight size={14} className="nav-chevron" /></button>
          <button className="nav-item" onClick={() => openModal("api-keys")} aria-label="API keys & connections" title="API keys & connections"><KeyRound size={17} /><span>API keys</span><ChevronRight size={14} className="nav-chevron" /></button>
          <button className="nav-item" onClick={() => openModal("library")} title="Scene library"><FolderOpen size={17} /><span>Scene library</span><span className="nav-count">{projects.length}</span></button>
          <button className="nav-item" onClick={() => openModal("standards")} title="Quality standards"><ShieldCheck size={17} /><span>Quality standards</span><ChevronRight size={14} className="nav-chevron" /></button>
          <button className={`nav-item ${activePanel === "settings" ? "active" : ""}`} onClick={openSettings} title="Settings" aria-current={activePanel === "settings" ? "page" : undefined}><Settings2 size={17} /><span>Settings</span>{activePanel === "settings" ? <span className="active-dot" /> : <ChevronRight size={14} className="nav-chevron" />}</button>
        </nav>
        <div className="recent-section">
          <button className="recent-heading" onClick={() => setHistoryOpen((value) => !value)} aria-expanded={historyOpen} aria-controls="chat-history-list" title={historyOpen ? "Minimize chat history" : "Expand chat history"}>
            <span className="nav-label">CHAT HISTORY</span>
            {historyOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {historyOpen && (
            <>
              <div className="recent-list" id="chat-history-list">
                {projects.length === 0 ? (
                  <p className="recent-empty">Your generated scenes<br />will appear here.</p>
                ) : projects.slice(0, showAllHistory ? projects.length : 4).map((project) => (
                  <button key={project.id} className={`recent-item ${currentProjectId === project.id ? "active" : ""}`} onClick={() => loadProject(project)} title={project.title}>
                    <span className="recent-icon"><Clapperboard size={14} /></span>
                    <span>{project.title}</span>
                  </button>
                ))}
              </div>
              {projects.length > 4 && (
                <button className="recent-more" onClick={() => setShowAllHistory((value) => !value)} aria-expanded={showAllHistory}>
                  {showAllHistory ? "See less" : "See more"}
                  {showAllHistory ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              )}
            </>
          )}
        </div>
        <div className="sidebar-bottom">
          <button className="rules-card" onClick={() => openModal("standards")}>
            <div className="rules-card-top"><span className="rules-icon"><WandSparkles size={16} /></span><span className="rules-status"><i /> RULES LOADED</span></div>
            <strong>CreVid Motion Standard</strong>
            <p>Six quality gates are active on every scene.</p>
            <span className="rules-link">View the standard <ChevronRight size={13} /></span>
          </button>
          <button type="button" className="workspace-profile" onClick={openSettings} aria-label="Open settings" title="Workspace settings">
            <span className="profile-avatar"><Sparkles size={15} /></span>
            <div><strong>CreVid workspace</strong><span>Saved in this browser</span></div>
            <Settings2 size={15} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <img className="mobile-brand" src="/assets/crevid-logo.png" alt="CreVid Studio" />
            <span>Workspace</span><ChevronRight size={13} /><strong>{activePanel === "settings" ? "Settings" : currentProject?.title || "Motion chat"}</strong>
          </div>
          <button className="command-trigger" onClick={() => openModal("palette")}>
            <Search size={15} /><span>Search or jump to…</span><kbd>⌘ K</kbd>
          </button>
          <div className="topbar-actions">
            <button className="api-keys-trigger" onClick={() => openModal("api-keys")} aria-label="API keys & connections" title="What, how many, and which API keys?"><KeyRound size={14} /><span>API keys</span></button>
            <button className={`connection-status ${config.mode}`} onClick={() => openModal("connection")} title="Scene generation AI settings">
              <i />{config.mode === "live" ? config.model || "Live AI" : "Demo mode"}<ChevronRight size={12} />
            </button>
            <span className="topbar-divider" />
            <button className="icon-button guide-trigger" onClick={() => openModal("guide")} aria-label="Open start here guide" title="Start here — feature guide"><CircleHelp size={17} /></button>
            <button className={`icon-button settings-trigger ${activePanel === "settings" ? "active" : ""}`} onClick={() => setActivePanel((current) => current === "settings" ? "studio" : "settings")} aria-label={activePanel === "settings" ? "Back to studio" : "Open settings"} title={activePanel === "settings" ? "Back to studio" : "Settings"}><Settings2 size={17} /></button>
            <button className="icon-button shortcuts-trigger" onClick={() => openModal("shortcuts")} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Keyboard size={18} /></button>
            {canvasMinimized && (
              <button
                className="icon-button canvas-restore-toggle"
                onClick={restoreCanvas}
                aria-label="Restore live canvas"
                aria-controls="crevid-workspace-panel"
                title="Restore live canvas"
              >
                <PanelRightOpen size={17} />
              </button>
            )}
            <button
              className="icon-button workspace-panel-toggle"
              onClick={() => {
                setWorkspaceCollapsed((value) => !value);
                setCanvasExpanded(false);
                setCanvasMinimized(false);
              }}
              aria-label={workspaceCollapsed ? "Expand workspace panel" : "Minimize workspace panel"}
              aria-expanded={!workspaceCollapsed}
              aria-controls="crevid-workspace-panel"
              title={workspaceCollapsed ? "Expand workspace panel" : "Minimize workspace panel"}
            >
              {workspaceCollapsed ? <PanelRightOpen size={17} /> : <PanelRightClose size={17} />}
            </button>
          </div>
        </header>

        <nav className="workspace-tabbar" aria-label="Chat workspaces">
          <div className="workspace-tabs">
            <div className={`workspace-tab ${!currentProjectId ? "active" : ""}`}>
              <button className="workspace-tab-open" onClick={() => openDraftWorkspace()} aria-current={!currentProjectId ? "page" : undefined} title="New chat workspace">
                <MessageSquarePlus size={14} /><span>New chat</span>
              </button>
              <button className="workspace-tab-export" onClick={() => openDraftWorkspace(true)} aria-label="Export video from New chat" title="Export this chat’s video"><Download size={12} /></button>
            </div>
            {projects.map((project) => (
              <div className={`workspace-tab ${currentProjectId === project.id ? "active" : ""}`} key={project.id}>
                <button className="workspace-tab-open" onClick={() => loadProject(project)} aria-current={currentProjectId === project.id ? "page" : undefined} title={project.title}>
                  <Clapperboard size={13} /><span>{project.title}</span>
                </button>
                <button className="workspace-tab-export" onClick={() => loadProject(project, true)} aria-label={`Export video from ${project.title}`} title={`Export ${project.title}`}><Download size={12} /></button>
              </div>
            ))}
          </div>
          <span className="workspace-tab-count">{projects.length}/8 chats</span>
        </nav>

        <div className="workspace" key={currentProjectId ?? "draft"} style={{ display: activePanel === "settings" ? "none" : undefined }} aria-hidden={activePanel === "settings"}>
          <section className="chat-panel" aria-label="CreVid motion chat">
            <div className="chat-header">
              <div><h2>Motion chat</h2><p>Describe it. We’ll direct it.</p></div>
              <span className="rules-badge"><ShieldCheck size={13} /> Rules on</span>
            </div>

            <div className="messages-scroll">
              {messages.length === 0 ? (
                <div className="welcome">
                  <div className="welcome-mark"><img src="/assets/crevid-mark.png" alt="" /></div>
                  <div className="eyebrow welcome-eyebrow">CREVID MOTION AI</div>
                  <h1>Give your idea<br /><em>motion.</em></h1>
                  <p className="welcome-copy">Describe a scene. I’ll storyboard it, animate it, and hold every frame to a strict quality bar.</p>
                  <button type="button" className="welcome-start-guide" onClick={() => openModal("guide")}><CircleHelp size={15} /><span>New here? Open the 5-minute <strong>Start here guide</strong></span><ChevronRight size={13} /></button>
                  <button className="welcome-key-guide" onClick={() => openModal("api-keys")}>
                    <KeyRound size={15} /><span><strong>Start with 0 API keys</strong><small>Demo + silent export are ready · See what optional live features need</small></span><ChevronRight size={14} />
                  </button>
                  <div className="suggestion-grid">
                    {SUGGESTIONS.map((suggestion) => (
                      <button key={suggestion.title} className="suggestion-card" onClick={() => void sendMessage(suggestion.prompt)} disabled={generating}>
                        <span className="suggestion-icon"><suggestion.icon size={17} /></span>
                        <strong>{suggestion.title}</strong>
                        <span>{suggestion.subtitle}</span>
                        <ArrowUp size={13} className="suggestion-arrow" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="message-list">
                  <div className="conversation-start"><span />TODAY<span /></div>
                  {messages.map((item) => (
                    <div key={item.id} className={`message-row ${item.role} ${item.error ? "message-error" : ""}`}>
                      {item.role === "assistant" && <span className="message-avatar"><img src="/assets/crevid-mark.png" alt="" /></span>}
                      <div className="message-content">
                        <div className="message-meta">{item.role === "assistant" ? "CreVid" : "You"}<time>{new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div>
                        <div className="message-bubble">{item.content}</div>
                      </div>
                    </div>
                  ))}
                  {generating && (
                    <div className="message-row assistant generating-message">
                      <span className="message-avatar"><img src="/assets/crevid-mark.png" alt="" /></span>
                      <div className="message-content">
                        <div className="message-meta">CreVid<span>DIRECTING</span></div>
                        <div className="generation-card">
                          <div className="generation-orbit"><span /><span /><span /></div>
                          <div><strong>{GENERATION_STEPS[generationStep]}…</strong><p>Applying the CreVid Motion Standard</p></div>
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            <div className="composer-area">
              <form className={`composer ${generating ? "is-generating" : ""}`} onSubmit={submit}>
                <textarea
                  ref={composerRef}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void sendMessage();
                    }
                  }}
                  placeholder="Describe a scene, mood, or story…"
                  aria-label="Describe your animation"
                  rows={1}
                  maxLength={MAX_PROMPT_LENGTH}
                  disabled={generating}
                />
                {promptOriginal !== null && input !== promptOriginal && (
                  <PromptDiff
                    original={promptOriginal}
                    current={input}
                    onAccept={() => { setPromptOriginal(null); notify("Enhancement accepted · your edited prompt is ready"); }}
                    onRevert={() => { setInput(promptOriginal); setPromptOriginal(null); notify("Original prompt restored", "info"); }}
                  />
                )}
                <div className="composer-toolbar">
                  <div className="composer-tags">
                    <span className="engine-chip"><Sparkles size={12} /> CreVid Motion AI</span>
                    <button
                      type="button"
                      className={`prompt-enhance-button ${isEnhancedPrompt(input) ? "is-enhanced" : ""}`}
                      onClick={enhancePrompt}
                      disabled={generating || input.trim().length < 2}
                      aria-label={isEnhancedPrompt(input) ? "Motion direction added" : "Enhance prompt"}
                      title="Explain the idea and add format, motion, camera, and ending direction"
                    >
                      <WandSparkles size={12} /><span>{isEnhancedPrompt(input) ? "Direction added" : "Enhance"}</span>
                    </button>
                    <span className="composer-mode">{config.mode === "live" ? config.model : "Built-in demo"}</span>
                  </div>
                  <div className="composer-actions">
                    <span className="character-count">{input.length > MAX_PROMPT_LENGTH - 200 ? `${input.length}/${MAX_PROMPT_LENGTH}` : "↵ to send"}</span>
                    <button
                      type={generating ? "button" : "submit"}
                      className="send-button"
                      disabled={!generating && input.trim().length < 2}
                      onClick={generating ? () => abortRef.current?.abort() : undefined}
                      aria-label={generating ? "Stop generation" : "Send message"}
                      title={generating ? "Stop generation" : "Send message"}
                    >
                      {generating ? <Square size={14} fill="currentColor" /> : <ArrowUp size={18} strokeWidth={2.5} />}
                    </button>
                  </div>
                </div>
              </form>
              <div className="composer-footnote"><span>Shift + ↵ for a new line</span><span><ShieldCheck size={11} /> Motion brief + quality checked</span></div>
            </div>
          </section>

          <section className="studio-panel" id="crevid-workspace-panel" aria-label="Live motion canvas">
            <div className="studio-beams" aria-hidden="true" />
            <div className="studio-header">
              <div className="studio-heading">
                <div className="eyebrow"><MonitorPlay size={13} /> LIVE CANVAS</div>
                <h2>{scene.title}</h2>
                <p>{scene.summary}</p>
              </div>
              <div className="studio-actions">
                <button className="export-button" onClick={() => openModal("export")} aria-label="Export video" title="Export video"><Download size={14} /><span>Export video</span></button>
                <button className="icon-button" onClick={() => openModal("standards")} aria-label="View quality standards" title="Quality standards"><ShieldCheck size={17} /></button>
                <button
                  className="icon-button canvas-minimize-toggle"
                  onClick={minimizeCanvas}
                  aria-label="Minimize live canvas"
                  aria-controls="crevid-workspace-panel"
                  title="Minimize live canvas"
                >
                  <PanelRightClose size={16} />
                </button>
                <button
                  className="icon-button canvas-expand-toggle"
                  onClick={toggleCanvasExpanded}
                  aria-label={canvasExpanded ? "Restore split workspace" : "Expand live canvas"}
                  aria-pressed={canvasExpanded}
                  aria-controls="crevid-workspace-panel"
                  title={canvasExpanded ? "Restore split workspace" : "Expand live canvas"}
                >
                  {canvasExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
              </div>
            </div>
            <ScenePlayer scene={scene} inspection={inspection} suspended={activePanel === "settings"} />
            <div className="director-toolbar" aria-label="Creative director tools">
              <button onClick={() => openModal("captions")}><Type size={13} /><span>Caption designer</span></button>
              <button onClick={() => openModal("brands")}><Palette size={13} /><span>Brand kits</span></button>
              <button onClick={() => openModal("variants")}><GitCompareArrows size={13} /><span>A/B variants</span></button>
            </div>
            <div className="scene-meta">
              <span><Clapperboard size={13} /> {scene.beats.length} beats</span>
              <span>{scene.duration.toFixed(1)} sec</span>
              <span>{scene.aspectRatio}</span>
              <span className={quality.status === "passed" ? "validated" : "validation-failed"}>
                {quality.status === "passed" ? <Check size={12} /> : <X size={12} />}
                {quality.status === "passed" ? "Validated" : "Needs review"}
              </span>
            </div>
            <QualityPanel report={quality} checking={qualityChecking} onRerun={() => void runQuality()} onShowStandards={() => openModal("standards")} onInspect={inspectIssue} />
            <div className="player-hint"><Keyboard size={12} /> Space to play · ← → to seek · L to loop · C for captions · F for fullscreen</div>
          </section>

          <aside className="canvas-rail" aria-label="Minimized live canvas controls">
            <button className="icon-button" onClick={restoreCanvas} aria-label="Restore live canvas from rail" aria-controls="crevid-workspace-panel" title="Restore live canvas"><PanelRightOpen size={17} /></button>
            <span className="workspace-rail-divider" />
            <span className="workspace-rail-label">CANVAS</span>
          </aside>

          <aside className="workspace-rail" aria-label="Minimized workspace controls">
            <button className="icon-button" onClick={() => {
              setWorkspaceCollapsed(false);
              setCanvasExpanded(false);
              setCanvasMinimized(false);
            }} aria-label="Expand workspace panel from rail" title="Expand workspace panel"><PanelRightOpen size={17} /></button>
            <span className="workspace-rail-divider" />
            <button className="icon-button" onClick={() => openModal("export")} aria-label="Export current chat video" title="Export current chat video"><Download size={16} /></button>
            <button className="icon-button" onClick={() => openModal("standards")} aria-label="Open quality standards from rail" title="Quality standards"><ShieldCheck size={16} /></button>
            <span className="workspace-rail-label">WORKSPACE</span>
          </aside>
        </div>

        {activePanel === "settings" && (
          <SettingsTab
            onBack={() => setActivePanel("studio")}
            onOpenModal={openModal}
            notify={notify}
            connectionLabel={config.mode === "live" ? config.model || "Live provider connected" : "Demo mode · no scene key required"}
            narrationLabel={config.narration.configured ? `${config.narration.providerName || "Provider"} configured` : "Not configured · optional"}
            cloudLabel={cloudUser ? cloudUser.email : config.cloud.configured ? "Sign in to synchronize" : "Local only · optional setup"}
          />
        )}
      </main>

      {modal === "palette" && (
        <Modal title="Command palette" eyebrow="CREVID WORKSPACE" onClose={() => setModal(null)} className="command-modal">
          <div className="command-search"><Search size={18} /><input value={paletteQuery} onChange={(event) => setPaletteQuery(event.target.value)} placeholder="Type a command…" aria-label="Search commands" onKeyDown={(event) => {
            if (event.key === "ArrowDown") { event.preventDefault(); setPaletteIndex((index) => (index + 1) % Math.max(1, filteredActions.length)); }
            if (event.key === "ArrowUp") { event.preventDefault(); setPaletteIndex((index) => (index - 1 + filteredActions.length) % Math.max(1, filteredActions.length)); }
            if (event.key === "Enter" && filteredActions[paletteIndex]) { event.preventDefault(); filteredActions[paletteIndex].run(); }
          }} /></div>
          <div className="command-list">
            {filteredActions.length === 0 ? <div className="command-empty">No matching commands</div> : filteredActions.map((action, index) => (
              <button key={action.id} className={index === paletteIndex ? "selected" : ""} onMouseEnter={() => setPaletteIndex(index)} onClick={action.run}>
                <span className="command-icon"><action.icon size={17} /></span>
                <span><strong>{action.label}</strong><small>{action.hint}</small></span>
                {index === paletteIndex && <kbd>↵</kbd>}
              </button>
            ))}
          </div>
          <div className="command-footer"><span>↑↓ Navigate</span><span>↵ Select</span><span>esc Close</span></div>
        </Modal>
      )}

      {modal === "guide" && (
        <StartHereModal onClose={() => setModal(null)} onNavigate={openGuideDestination} onUseStarter={useGuideStarter} />
      )}

      {modal === "standards" && (
        <Modal title="CreVid Motion Standard" eyebrow="REFINED QUALITY RULES · V2" onClose={() => setModal(null)} className="standards-modal">
          <p className="modal-intro">Every generated scene must pass all six gates before it reaches the canvas. A failed gate is returned for repair—not hidden behind a success badge.</p>
          <div className="standards-grid">
            {STANDARDS.map((standard, index) => <div className="standard-item" key={standard.title}><span>0{index + 1}</span><div><strong>{standard.title}</strong><p>{standard.text}</p></div></div>)}
          </div>
          <div className="modal-callout"><ShieldCheck size={18} /><div><strong>Alive. Composed. True. Smooth.</strong><p>CreVid’s own refined checks for deterministic SVG playback and reduced-motion support.</p></div></div>
          <button className="primary-modal-button" onClick={() => { setModal(null); void runQuality(); }}><ShieldCheck size={16} /> Re-run checks on this scene</button>
        </Modal>
      )}

      {modal === "shortcuts" && (
        <Modal title="Keyboard shortcuts" eyebrow="MOVE AT THE SPEED OF THOUGHT" onClose={() => setModal(null)} className="shortcuts-modal">
          <div className="shortcut-group"><h3>Workspace</h3>{[["Command palette", "⌘ / Ctrl + K"], ["This shortcut guide", "?"], ["Send message", "Enter"], ["New line", "Shift + Enter"], ["Close dialog", "Esc"]].map(([label, key]) => <div className="shortcut-row" key={label}><span>{label}</span><kbd>{key}</kbd></div>)}</div>
          <div className="shortcut-group"><h3>Scene player <span>Focus the player first</span></h3>{[["Play / pause", "Space"], ["Seek backward / forward", "← / →"], ["Seek five seconds", "Shift + ← / →"], ["Restart", "Home"], ["Loop preview", "L"], ["Captions", "C"], ["Slower / faster", "< / >"], ["Fullscreen", "F"]].map(([label, key]) => <div className="shortcut-row" key={label}><span>{label}</span><kbd>{key}</kbd></div>)}</div>
        </Modal>
      )}

      {modal === "export" && (
        <ExportModal
          scene={scene}
          quality={quality}
          narrationConfig={config.narration}
          onClose={() => setModal(null)}
          onOpenNarration={() => openModal("narration")}
          onExportJson={exportCurrent}
          notify={notify}
        />
      )}

      {modal === "captions" && (
        <CaptionDesignerModal scene={scene} onClose={() => setModal(null)} onApply={applyScene} notify={notify} />
      )}

      {modal === "brands" && (
        <BrandKitsModal scene={scene} onClose={() => setModal(null)} onApply={applyScene} notify={notify} />
      )}

      {modal === "variants" && (
        <VariantsModal scene={scene} onClose={() => setModal(null)} onApply={applyScene} notify={notify} />
      )}

      {modal === "api-keys" && (
        <ApiKeysModal
          config={config}
          cloudUser={cloudUser}
          onClose={() => setModal(null)}
          onOpenConnection={() => openModal("connection")}
          onOpenNarration={() => openModal("narration")}
          onOpenAccount={() => openModal("account")}
        />
      )}

      {modal === "connection" && (
        <ConnectionModal
          config={config}
          cloudUser={cloudUser}
          onClose={() => setModal(null)}
          onConfigChange={setConfig}
          onOpenNarration={() => openModal("narration")}
          notify={notify}
        />
      )}

      {modal === "narration" && (
        <NarrationModal
          config={config}
          cloudUser={cloudUser}
          onClose={() => setModal(null)}
          onConfigChange={setConfig}
          notify={notify}
        />
      )}

      {modal === "account" && (
        <AccountModal
          config={config}
          user={cloudUser}
          projectCount={projects.length}
          onUserChange={setCloudUser}
          onSync={synchronizeLibrary}
          onClose={() => setModal(null)}
          notify={notify}
        />
      )}

      {modal === "library" && (
        <Modal title="Scene library" eyebrow={cloudUser ? `LOCAL + CLOUD · ${cloudUser.email}` : "SAVED IN THIS BROWSER"} onClose={() => setModal(null)} className="library-modal">
          <div className="library-toolbar">
            <span><Cloud size={14} /> {cloudUser ? "Account connected · sync is manual" : "Local mode · cloud sync is optional"}</span>
            <button className="secondary-modal-button" onClick={() => openModal("account")}><Cloud size={14} /> {cloudUser ? "Sync account" : "Set up cloud"}</button>
          </div>
          {projects.length === 0 ? (
            <div className="library-empty"><span><FolderOpen size={26} /></span><h3>Your next scene belongs here</h3><p>Generate an animation and it will be saved locally for quick access.</p><button className="primary-modal-button" onClick={focusComposer}><Plus size={16} /> Create your first scene</button></div>
          ) : (
            <div className="library-list">
              {projects.map((project) => <div className="library-item" key={project.id}>
                <button className="library-open" onClick={() => loadProject(project)}>
                  <span className="library-thumb"><Clapperboard size={19} /></span>
                  <span><strong>{project.title}</strong><small>{new Date(project.updatedAt).toLocaleDateString()} · {project.scene.duration.toFixed(1)}s · {project.mode === "live" ? "Live AI" : "Demo"}</small></span>
                  <span className="library-score"><Check size={12} /> {project.quality.score}</span>
                </button>
                <button className="icon-button delete-button" onClick={() => deleteProject(project.id)} aria-label={`Delete ${project.title}`} title="Delete scene"><Trash2 size={15} /></button>
              </div>)}
            </div>
          )}
          <p className="library-note"><Info size={13} /> Up to eight scenes are stored locally. Deletions are remembered for cloud sync. Export video or JSON for a portable copy.</p>
        </Modal>
      )}

      {toast && (
        <div className={`toast ${toast.type}`} role="status" key={toast.id}>
          {toast.type === "success" ? <CheckCircle2 size={17} /> : toast.type === "error" ? <CircleAlert size={17} /> : <Info size={17} />}
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={14} /></button>
        </div>
      )}
    </div>
  );
}
