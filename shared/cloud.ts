export interface CloudPublicConfig {
  configured: boolean;
  provider: "supabase" | null;
  url: string | null;
  publishableKey: string | null;
  setupError?: string;
}

export interface CloudUser {
  id: string;
  email: string;
}

export const EMPTY_CLOUD_CONFIG: CloudPublicConfig = {
  configured: false,
  provider: null,
  url: null,
  publishableKey: null,
};
