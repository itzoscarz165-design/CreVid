import type { ChatMessage, QualityReport, Scene } from "../shared/scene.ts";

export interface Project {
  id: string;
  title: string;
  prompt: string;
  scene: Scene;
  quality: QualityReport;
  messages: ChatMessage[];
  mode: "demo" | "live";
  updatedAt: string;
}

export interface PublicConfig {
  mode: "demo" | "live";
  model: string | null;
  rules: string;
  qualityGates: number;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}
