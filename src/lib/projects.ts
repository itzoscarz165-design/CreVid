import { reviewScene } from "../../shared/quality.ts";
import { sceneSchema } from "../../shared/scene.ts";
import type { ChatMessage } from "../../shared/scene.ts";
import type { Project, ProjectTombstone } from "../types.ts";

const STORAGE_KEY = "crevid:projects:v1";
const TOMBSTONE_STORAGE_KEY = "crevid:project-tombstones:v1";
export const LOCAL_PROJECT_LIMIT = 8;

function validTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
}

/** Revalidate untrusted local/cloud data and recompute quality instead of trusting a stored badge. */
export function parseProject(value: unknown, allowLegacyTimestamp = false): Project | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<Project>;
  const hasValidUpdatedAt = validTimestamp(candidate.updatedAt);
  if (!hasValidUpdatedAt && !allowLegacyTimestamp) return null;
  const parsedScene = sceneSchema.safeParse(candidate.scene);
  if (!parsedScene.success || typeof candidate.id !== "string" || !candidate.id || candidate.id.length > 128 || typeof candidate.prompt !== "string" || candidate.prompt.length > 4000) return null;
  const quality = reviewScene(parsedScene.data);
  if (quality.status !== "passed") return null;
  const messages = Array.isArray(candidate.messages)
    ? candidate.messages.slice(0, 100).filter(
        (message): message is ChatMessage =>
          Boolean(message) &&
          typeof message.id === "string" && message.id.length <= 128 &&
          (message.role === "user" || message.role === "assistant") &&
          typeof message.content === "string" && message.content.length <= 4000 &&
          validTimestamp(message.createdAt) &&
          (message.error === undefined || typeof message.error === "boolean"),
      ).map((message): ChatMessage => ({
        id: message.id,
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        ...(message.error ? { error: true } : {}),
      }))
    : [];
  return {
    id: candidate.id,
    title: parsedScene.data.title,
    prompt: candidate.prompt,
    scene: parsedScene.data,
    quality,
    messages,
    mode: candidate.mode === "live" ? "live" : "demo",
    updatedAt: validTimestamp(candidate.updatedAt) ? candidate.updatedAt : new Date().toISOString(),
  };
}

export function readProjects(): Project[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.slice(0, LOCAL_PROJECT_LIMIT).flatMap((item): Project[] => {
      const project = parseProject(item, true);
      return project ? [project] : [];
    });
  } catch {
    return [];
  }
}

export function writeProjects(projects: Project[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects.slice(0, LOCAL_PROJECT_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

export function readProjectTombstones(): ProjectTombstone[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(TOMBSTONE_STORAGE_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    const byId = new Map<string, ProjectTombstone>();
    for (const item of value.slice(0, 200)) {
      if (!item || typeof item !== "object") continue;
      const candidate = item as Partial<ProjectTombstone>;
      if (typeof candidate.id !== "string" || !candidate.id || candidate.id.length > 128 || !validTimestamp(candidate.deletedAt)) continue;
      const existing = byId.get(candidate.id);
      if (!existing || Date.parse(candidate.deletedAt) > Date.parse(existing.deletedAt)) {
        byId.set(candidate.id, { id: candidate.id, deletedAt: candidate.deletedAt });
      }
    }
    return [...byId.values()];
  } catch {
    return [];
  }
}

export function writeProjectTombstones(tombstones: ProjectTombstone[]): boolean {
  try {
    const newest = [...tombstones]
      .sort((left, right) => Date.parse(right.deletedAt) - Date.parse(left.deletedAt) || left.id.localeCompare(right.id))
      .slice(0, 200);
    localStorage.setItem(TOMBSTONE_STORAGE_KEY, JSON.stringify(newest));
    return true;
  } catch {
    return false;
  }
}

export function upsertProject(projects: readonly Project[], project: Project): Project[] {
  return [project, ...projects.filter((item) => item.id !== project.id)].slice(0, LOCAL_PROJECT_LIMIT);
}

export function downloadScene(project: Pick<Project, "title" | "scene" | "quality">): void {
  const blob = new Blob([JSON.stringify({ scene: project.scene, quality: project.quality }, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const slug = project.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  anchor.href = url;
  anchor.download = `${slug || "crevid-scene"}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
