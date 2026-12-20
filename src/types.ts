import type { ChatMessage, QualityReport, Scene } from "../shared/scene.ts";
import type { ProviderAuthStyle, ProviderTokenField } from "../shared/providers.ts";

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
  provider: string | null;
  providerName: string | null;
  baseURL: string | null;
  keySource: "local" | "environment" | null;
  keyConfigured: boolean;
  keyRequired: boolean;
  authStyle: ProviderAuthStyle;
  tokenField: ProviderTokenField;
  rules: string;
  qualityGates: number;
  setupError?: string;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}
