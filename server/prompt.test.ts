import assert from "node:assert/strict";
import test from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import {
  enhanceMotionPrompt,
  isEnhancedPrompt,
  MAX_PROMPT_LENGTH,
  PROMPT_DIRECTION_HEADER,
  promptSource,
  titleFromPrompt,
} from "../shared/prompt.ts";
import { reviewScene } from "../shared/quality.ts";

const prompts = [
  "Create a 12-second product launch for a creative app",
  "Explain how ideas become motion in three simple steps",
  "Make a cinematic story about curiosity",
  "Animate a bold title ident for CreVid",
  "Make a 20-second paper-cut short about starting something new",
  "Create a 36-second landscape paper puppet about a fox crossing a wall",
  "Create a 36-second vertical paper puppet TikTok about a fox crossing a wall",
];

test("prompt enhancement adds explicit animation direction and remains editable", () => {
  const original = "Make a playful product launch for a creative app";
  const enhanced = enhanceMotionPrompt(original);
  assert.ok(enhanced.startsWith(original));
  assert.ok(isEnhancedPrompt(enhanced));
  assert.equal(promptSource(enhanced), original);
  assert.match(enhanced, new RegExp(PROMPT_DIRECTION_HEADER));
  assert.match(enhanced, /Format: 16:9 landscape motion spot/);
  assert.match(enhanced, /Creative explanation: Expand the author's exact idea into a clear visual story/);
  assert.match(enhanced, /Establish the subject and context, demonstrate the main action or benefit/);
  assert.match(enhanced, /resolve with a concise takeaway/);
  assert.match(enhanced, /controlled spring overshoot/);
  assert.match(enhanced, /visible entrance, one clear main action, secondary follow-through/);
  assert.match(enhanced, /stable, high-contrast final frame/);
  assert.equal(enhanceMotionPrompt(enhanced), enhanced, "enhancement must be idempotent");
  assert.ok(enhanced.length <= MAX_PROMPT_LENGTH);
});

test("prompt enhancement preserves format, runtime, and short-form intent", () => {
  const puppet = enhanceMotionPrompt("Create a 36-second vertical paper puppet TikTok about a fox crossing a wall");
  assert.match(puppet, /9:16 vertical paper-puppet film with articulated joints/);
  assert.match(puppet, /honor the requested 36 seconds/);
  assert.match(puppet, /follow or creation CTA/);
  assert.match(puppet, /Motivate each pan or zoom/);

  const paper = enhanceMotionPrompt("Make a 20-second paper-cut short about starting something new");
  assert.match(paper, /9:16 vertical paper-cut film with layered sheets/);
  assert.doesNotMatch(paper, /articulated joints/);
});

test("prompt enhancement never truncates a long author prompt", () => {
  const atLimit = `Create an animation about ${"W".repeat(MAX_PROMPT_LENGTH)}`.slice(0, MAX_PROMPT_LENGTH);
  assert.equal(enhanceMotionPrompt(atLimit), atLimit);
  assert.equal(atLimit.length, MAX_PROMPT_LENGTH);

  const overLimit = `Create an animation about ${"W".repeat(MAX_PROMPT_LENGTH + 500)}`;
  assert.equal(enhanceMotionPrompt(overLimit), overLimit, "the compiler must not cut the author's words");
  assert.equal(enhanceMotionPrompt("  "), "");
});

test("enhanced prompts produce the same validated demo scenes as the original words", () => {
  for (const prompt of prompts) {
    const original = createDemoScene(prompt);
    const enhancedPrompt = enhanceMotionPrompt(prompt);
    const enhanced = createDemoScene(enhancedPrompt);
    assert.deepEqual(enhanced, original, prompt);
    assert.equal(titleFromPrompt(enhancedPrompt), titleFromPrompt(prompt), prompt);
    assert.equal(reviewScene(enhanced).status, "passed", prompt);
  }
});
