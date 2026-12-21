import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import {
  mixNarrationClips,
  NARRATION_SAMPLE_RATE,
  narrationBase64ToBytes,
  resampleNarration,
  stretchNarration,
  trimNarrationSilence,
} from "../src/lib/narrationAudio.ts";

function tone(seconds: number, frequency: number, sampleRate = NARRATION_SAMPLE_RATE): Float32Array {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = Math.sin(index / sampleRate * frequency * Math.PI * 2) * 0.4;
  }
  return samples;
}

test("narration base64 validation and resampling are deterministic", () => {
  assert.deepEqual(Array.from(narrationBase64ToBytes("AQID")), [1, 2, 3]);
  assert.throws(() => narrationBase64ToBytes("not base64!"), /invalid base64/);
  const input = new Float32Array([0, 1, 0, -1]);
  const output = resampleNarration(input, 4, 8);
  assert.equal(output.length, 8);
  assert.equal(output[0], 0);
  assert.equal(output[2], 1);
  assert.ok(output.every(Number.isFinite));
});

test("edge silence trimming retains a short natural padding", () => {
  const samples = new Float32Array(1000);
  samples.fill(0.5, 400, 600);
  const trimmed = trimNarrationSilence(samples, 1000);
  assert.equal(trimmed.length, 280);
  assert.equal(trimmed[0], 0);
  assert.equal(trimmed[40], 0.5);
  assert.throws(() => trimNarrationSilence(new Float32Array(100), 1000), /only silence/);
});

test("WSOLA draining preserves short and long signals without zero-fill or speech truncation", async () => {
  for (const seconds of [0.25, 2]) {
    const input = tone(seconds, 440);
    const maximumFrames = Math.ceil(input.length / 2 + NARRATION_SAMPLE_RATE * 0.12);
    const output = await stretchNarration(input, NARRATION_SAMPLE_RATE, 2, maximumFrames);
    assert.ok(output.length > input.length / 2 - NARRATION_SAMPLE_RATE * 0.08);
    assert.ok(output.length <= maximumFrames, "Natural output must fit without slicing");
    let peak = 0;
    let energy = 0;
    for (const sample of output) {
      peak = Math.max(peak, Math.abs(sample));
      energy += sample * sample;
    }
    assert.ok(peak > 0.25);
    assert.ok(energy > (seconds === 0.25 ? 200 : 1000));
  }
  await assert.rejects(stretchNarration(tone(2, 440), NARRATION_SAMPLE_RATE, 2, NARRATION_SAMPLE_RATE * 0.5), /exceeds its beat/);
  await assert.rejects(stretchNarration(tone(1, 440), NARRATION_SAMPLE_RATE, 3, 1000), /supported range/);
});

test("narration mixes at exact cumulative beat offsets with silent separation padding", async () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const clips = scene.beats.map((beat, index) => ({
    beatId: beat.id,
    samples: tone(0.5, 220 + index * 110, 24000),
    sampleRate: 24000,
  }));
  const mix = await mixNarrationClips(scene, clips);
  assert.equal(mix.length, Math.round(scene.duration * NARRATION_SAMPLE_RATE));
  let startSeconds = 0;
  for (const beat of scene.beats) {
    const start = Math.round(startSeconds * NARRATION_SAMPLE_RATE);
    const end = Math.round((startSeconds + beat.duration) * NARRATION_SAMPLE_RATE);
    const startPadding = Math.round(0.06 * NARRATION_SAMPLE_RATE);
    const endPadding = Math.round(0.16 * NARRATION_SAMPLE_RATE);
    for (let index = start; index < start + startPadding; index += 1) assert.equal(mix[index], 0);
    for (let index = end - endPadding; index < end; index += 1) assert.equal(mix[index], 0);
    let energy = 0;
    for (let index = start + startPadding; index < end - endPadding; index += 1) energy += mix[index] * mix[index];
    assert.ok(energy > 100);
    startSeconds += beat.duration;
  }
});

test("narration mixing rejects missing, duplicate, unknown, and extreme-overrun clips", async () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const valid = scene.beats.map((beat) => ({ beatId: beat.id, samples: tone(0.25, 330), sampleRate: NARRATION_SAMPLE_RATE }));
  await assert.rejects(mixNarrationClips(scene, valid.slice(1)), /missing/);
  await assert.rejects(mixNarrationClips(scene, [...valid, valid[0]]), /Duplicate/);
  await assert.rejects(mixNarrationClips(scene, valid.map((clip, index) => index === 0 ? { ...clip, beatId: "unknown" } : clip)), /unknown beat/);
  const overrun = valid.map((clip, index) => index === 0 ? { ...clip, samples: tone(scene.beats[0].duration * 3, 330) } : clip);
  await assert.rejects(mixNarrationClips(scene, overrun), /too long/);
});

test("moderate narration overruns use headroom and retain exact beat separation", async () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const maximumSeconds = scene.beats[0].duration - 0.22;
  const clips = scene.beats.map((beat, index) => ({
    beatId: beat.id,
    samples: tone(index === 0 ? maximumSeconds * 1.15 : 0.25, 330 + index * 55),
    sampleRate: NARRATION_SAMPLE_RATE,
  }));
  const mix = await mixNarrationClips(scene, clips);
  const firstEnd = Math.round(scene.beats[0].duration * NARRATION_SAMPLE_RATE);
  for (let index = firstEnd - Math.round(0.16 * NARRATION_SAMPLE_RATE); index < firstEnd; index += 1) assert.equal(mix[index], 0);
  let energy = 0;
  for (let index = 0; index < firstEnd; index += 1) energy += mix[index] * mix[index];
  assert.ok(energy > 1000, "The fitted first clip must retain audible speech");
});

test("narration cancellation is checked before mixing", async () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const controller = new AbortController();
  controller.abort();
  const clips = scene.beats.map((beat) => ({ beatId: beat.id, samples: tone(0.25, 330), sampleRate: NARRATION_SAMPLE_RATE }));
  await assert.rejects(mixNarrationClips(scene, clips, controller.signal), (error: unknown) => error instanceof Error && error.name === "AbortError");
});
