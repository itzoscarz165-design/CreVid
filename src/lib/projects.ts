import { reviewScene } from "../../shared/quality.ts";
import { sceneSchema } from "../../shared/scene.ts";
import type { ChatMessage } from "../../shared/scene.ts";
import type { Project } from "../types.ts";

const STORAGE_KEY = "crevid:projects:v1";

export function readProjects(): Project[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.flatMap((item): Project[] => {
      if (!item || typeof item !== "object") return [];
      const candidate = item as Partial<Project>;
      const parsedScene = sceneSchema.safeParse(candidate.scene);
      if (!parsedScene.success || typeof candidate.id !== "string" || typeof candidate.prompt !== "string") return [];
      const quality = reviewScene(parsedScene.data);
      if (quality.status !== "passed") return [];
      const messages = Array.isArray(candidate.messages)
        ? candidate.messages.filter(
            (message): message is ChatMessage =>
              Boolean(message) &&
              typeof message.id === "string" &&
              (message.role === "user" || message.role === "assistant") &&
              typeof message.content === "string" &&
              typeof message.createdAt === "string",
          )
        : [];
      return [
        {
          id: candidate.id,
          title: parsedScene.data.title,
          prompt: candidate.prompt,
          scene: parsedScene.data,
          quality,
          messages,
          mode: candidate.mode === "live" ? "live" : "demo",
          updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : new Date().toISOString(),
        },
      ];
    });
  } catch {
    return [];
  }
}

export function writeProjects(projects: Project[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects.slice(0, 8)));
  } catch {
    // The current session still works when storage is unavailable or full.
  }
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
