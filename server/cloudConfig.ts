import { EMPTY_CLOUD_CONFIG } from "../shared/cloud.ts";
import type { CloudPublicConfig } from "../shared/cloud.ts";

function validateProjectURL(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("SUPABASE_URL must be a valid project URL");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname.toLowerCase());
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("SUPABASE_URL must use HTTPS (HTTP is allowed only for loopback development)");
  }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new Error("SUPABASE_URL must be the project origin without credentials, paths, query parameters, or a fragment");
  }
  return url.origin;
}

function validatePublishableKey(value: string): void {
  if (!value || value.length > 512 || /\s/.test(value)) throw new Error("SUPABASE_PUBLISHABLE_KEY is invalid");
  if (value.startsWith("sb_secret_") || value.includes("service_role")) {
    throw new Error("Never expose a Supabase service-role or secret key to CreVid browsers");
  }
  if (value.startsWith("eyJ")) {
    try {
      const payload = value.split(".")[1];
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { role?: string };
      if (claims.role === "service_role") throw new Error("Never expose a Supabase service-role key to CreVid browsers");
    } catch (error) {
      if (error instanceof Error && error.message.includes("service-role")) throw error;
      throw new Error("SUPABASE_PUBLISHABLE_KEY must be a valid publishable or anon key");
    }
  }
}

/** Environment-only configuration. The publishable key is public; RLS protects every project row. */
export function getPublicCloudSettings(): CloudPublicConfig {
  const urlValue = process.env.SUPABASE_URL?.trim() || "";
  const keyValue = (process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || process.env.SUPABASE_ANON_KEY?.trim() || "");
  if (!urlValue && !keyValue) return { ...EMPTY_CLOUD_CONFIG, provider: "supabase" };
  try {
    if (!urlValue || !keyValue) throw new Error("Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to enable cloud sync");
    const url = validateProjectURL(urlValue);
    validatePublishableKey(keyValue);
    return { configured: true, provider: "supabase", url, publishableKey: keyValue };
  } catch (error) {
    return {
      ...EMPTY_CLOUD_CONFIG,
      provider: "supabase",
      setupError: error instanceof Error ? error.message : "Supabase cloud configuration is invalid",
    };
  }
}
