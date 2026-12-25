import { brandKitSchema } from "../../shared/brand.ts";
import type { BrandKit } from "../../shared/brand.ts";

const STORAGE_KEY = "crevid:brand-kits:v1";
export const BRAND_KIT_LIMIT = 12;

export function readBrandKits(): BrandKit[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.slice(0, BRAND_KIT_LIMIT).flatMap((item) => {
      const parsed = brandKitSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
  } catch {
    return [];
  }
}

export function writeBrandKits(kits: BrandKit[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(kits.slice(0, BRAND_KIT_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

export function upsertBrandKit(kits: BrandKit[], kit: BrandKit): BrandKit[] {
  return [kit, ...kits.filter((item) => item.id !== kit.id)].slice(0, BRAND_KIT_LIMIT);
}
