/** Prompt parsing shared by the landscape demo and the vertical paper-cut generator. */

export function titleFromPrompt(prompt: string): string {
  const cleaned = prompt
    .replace(/\b\d+(?:\.\d+)?\s*(?:-|\s)?seconds?\b/gi, "")
    .replace(/^(please\s+)?(create|make|generate|animate|design|build)\s+(me\s+)?/i, "")
    .replace(/^(an?\s+)?(animation|video|scene|motion\s+graphic|motion\s+piece|short|paper-cut\s+short)\s*/i, "")
    .replace(/^(about|for)\s+/i, "")
    .replace(/[.!?]+$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const value = cleaned.length >= 3 ? cleaned : "Untitled motion study";
  const shortened = value.length <= 46 ? value : `${value.slice(0, 45).replace(/\s+\S*$/, "")}…`;
  return shortened.charAt(0).toUpperCase() + shortened.slice(1);
}

/** The first explicit duration in the prompt, or null when the prompt does not request one. */
export function requestedDurationSeconds(prompt: string): number | null {
  const match = prompt.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?seconds?/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/**
 * Vertical paper-cut shorts are requested with words that mean "phone-sized, tactile, cut-paper",
 * not with the product/explainer/story words the landscape demo already handles.
 */
export function isPaperRequest(prompt: string): boolean {
  return /\bpaper|papercut|paper[\s-]cut|stop[\s-]?motion|collage|cut[\s-]?out|tiktok|reels?\b|short[\s-]?form|shorts\b|vertical|9:16|portrait|upright/i.test(prompt);
}

/** Explicit short-form requests get a hook, chapter labels, and a follow CTA in vertical demos. */
export function isShortFormRequest(prompt: string): boolean {
  return /\btiktok\b|\breels?\b|\bshorts\b|\bshort[\s-]?form\b/i.test(prompt);
}

/** A wider stage is only used when the prompt actually asks for one. */
export function wantsLandscape(prompt: string): boolean {
  return /\blandscape\b|\bwide[s]?\b|16:9|\bcinematic\b/i.test(prompt);
}

/** Puppet shorts need jointed characters, so they are requested by name rather than by "paper". */
export function isPuppetRequest(prompt: string): boolean {
  return /\bpuppets?\b|\bmarionette|cut[\s-]?out character|paper character|jointed|animated character|\bpaper puppet\b/i.test(prompt);
}
