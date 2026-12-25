import { logoDataSchema } from "../../shared/scene.ts";

const INPUT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_INPUT_BYTES = 3 * 1024 * 1024;

export interface ProcessedBrandLogo {
  src: string;
  aspectRatio: number;
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The logo file could not be read"));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("The logo file could not be read"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error("Choose a valid PNG, JPEG, or WebP image"));
    image.onload = () => resolve(image);
    image.src = src;
  });
}

/** Resize and re-encode locally; the original file is never uploaded or persisted. */
export async function fileToBrandLogo(file: File): Promise<ProcessedBrandLogo> {
  if (!INPUT_TYPES.has(file.type)) throw new Error("Choose a PNG, JPEG, or WebP logo. SVG and other formats are not accepted.");
  if (file.size <= 0) throw new Error("The selected logo file is empty");
  if (file.size > MAX_INPUT_BYTES) throw new Error("Choose a logo smaller than 3 MB");
  const image = await loadImage(await readFile(file));
  const naturalWidth = image.naturalWidth;
  const naturalHeight = image.naturalHeight;
  if (naturalWidth < 8 || naturalHeight < 8 || naturalWidth > 4096 || naturalHeight > 4096) {
    throw new Error("Logo dimensions must be between 8 and 4096 pixels on each side");
  }
  const aspectRatio = naturalWidth / naturalHeight;
  if (aspectRatio < 0.1 || aspectRatio > 10) throw new Error("Choose a logo with an aspect ratio between 1:10 and 10:1");

  // Try smaller/lower-quality local encodes before asking the user to simplify the artwork.
  for (const maxDimension of [256, 192, 128]) {
    const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not process the logo locally");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.84, 0.72, 0.6]) {
      const src = canvas.toDataURL("image/webp", quality);
      if (logoDataSchema.safeParse(src).success) return { src, aspectRatio };
    }
  }
  throw new Error("The logo is still too large after local resizing; choose a simpler image");
}
