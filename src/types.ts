import type { ChatMessage, QualityReport, Scene } from "../shared/scene.ts";
import type {
  ProviderApiStyle,
  ProviderAuthStyle,
  ProviderReasoningEffort,
  ProviderResponseFormat,
  ProviderTemperatureMode,
  ProviderTokenField,
} from "../shared/providers.ts";
import type { NarrationPublicConfig } from "../shared/narration.ts";
import type { CloudPublicConfig } from "../shared/cloud.ts";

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

export interface ProjectTombstone {
  id: string;
  deletedAt: string;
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
  apiStyle: ProviderApiStyle;
  authStyle: ProviderAuthStyle;
  tokenField: ProviderTokenField;
  responseFormat: ProviderResponseFormat;
  temperatureMode: ProviderTemperatureMode;
  reasoningEffort: ProviderReasoningEffort;
  rules: string;
  qualityGates: number;
  narration: NarrationPublicConfig;
  cloud: CloudPublicConfig;
  setupError?: string;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}
