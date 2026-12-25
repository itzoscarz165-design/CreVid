import { applyBrandKit, createBrandKit } from "./brand.ts";
import type { BrandKit } from "./brand.ts";
import { reviewScene } from "./quality.ts";
import type { QualityReport, Scene } from "./scene.ts";

export interface CreativeVariant {
  id: "original" | "bold" | "calm";
  name: string;
  description: string;
  scene: Scene;
  quality: QualityReport;
}

const VARIANT_STYLES = {
  bold: {
    name: "Bold pulse",
    description: "Warm high-contrast palette · faster ease-out movement",
    palette: { background: "#111113", foreground: "#FFF7ED", accent: "#FF8A5C", muted: "#C0B4AA" },
    motion: "bold",
  },
  calm: {
    name: "Calm clarity",
    description: "Cool palette · softer ease-in-out movement",
    palette: { background: "#101819", foreground: "#EDF5F1", accent: "#8FC7B5", muted: "#A7BBB5" },
    motion: "calm",
  },
} as const;

/** Local, deterministic A/B/C interpretations. No provider request or API key is required. */
export function createCreativeVariants(scene: Scene): CreativeVariant[] {
  const variants: CreativeVariant[] = [{
    id: "original",
    name: "Original",
    description: "Your current palette, typography, captions, and motion",
    scene: structuredClone(scene),
    quality: reviewScene(scene),
  }];
  for (const id of ["bold", "calm"] as const) {
    const style = VARIANT_STYLES[id];
    const base = createBrandKit(scene, style.name, `variant-${id}`, "1970-01-01T00:00:00.000Z");
    // Paper and puppet artwork often uses custom card colors beyond the four palette roles.
    // Preserve those palettes rather than risking light copy on an unchanged light card.
    const recolor = scene.format === "spot" || scene.format === undefined;
    const kit: BrandKit = {
      ...base,
      palette: recolor ? { ...style.palette } : { ...scene.palette },
      motion: style.motion,
      showWordmark: false,
    };
    const variantScene = applyBrandKit(scene, kit);
    variants.push({
      id,
      name: style.name,
      description: recolor ? style.description : `Original artwork palette · ${id === "bold" ? "faster ease-out" : "softer ease-in-out"} movement`,
      scene: variantScene,
      quality: reviewScene(variantScene),
    });
  }
  return variants;
}
