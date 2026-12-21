import type { NextFunction, Request, Response } from "express";

function hostname(value: string): string {
  try {
    return new URL(`http://${value}`).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isAllowedHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = hostname(host);
  const additional = (process.env.CREVID_ALLOWED_HOSTS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return name === "localhost"
    || name === "127.0.0.1"
    || name === "[::1]"
    || name === "::1"
    || name === "e2b.app"
    || name.endsWith(".e2b.app")
    || additional.includes(name)
    || additional.includes(host.toLowerCase());
}

export function isSameOrigin(request: Request): boolean {
  const fetchSite = request.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  const origin = request.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host.toLowerCase() === request.get("host")?.toLowerCase();
  } catch {
    return false;
  }
}

export function productionContentSecurityPolicy(cloudOrigin?: string | null): string {
  const connectSource = cloudOrigin ? ` 'self' ${cloudOrigin}` : " 'self'";
  return `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src${connectSource}; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self' https://*.e2b.app`;
}

export function localRequestGuard(request: Request, response: Response, next: NextFunction): void {
  if (!isAllowedHost(request.get("host"))) {
    response.status(403).json({ error: "This host is not allowed to access CreVid" });
    return;
  }
  if (!isSameOrigin(request)) {
    response.status(403).json({ error: "Cross-origin requests to the local CreVid API are not allowed" });
    return;
  }
  next();
}
