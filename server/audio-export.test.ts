import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeAudioPacketTiming,
  selectNarrationAudioConfig,
} from "../src/lib/audioExport.ts";

test("narration audio selection falls back from AAC to Opus and fails closed", async () => {
  const attempted: string[] = [];
  const config = await selectNarrationAudioConfig("mp4", async (candidate) => {
    attempted.push(candidate.codec);
    return candidate.codec === "opus";
  });
  assert.equal(config?.codec, "opus");
  assert.equal(config?.muxerCodec, "opus");
  assert.equal(config?.sampleRate, 48000);
  assert.equal(config?.numberOfChannels, 1);
  assert.deepEqual(attempted, ["mp4a.40.2", "opus"]);
  const webm = await selectNarrationAudioConfig("webm", async (candidate) => candidate.codec === "opus");
  assert.equal(webm?.muxerCodec, "opus");
  assert.equal(await selectNarrationAudioConfig("mp4", async () => false), null);
  assert.equal(await selectNarrationAudioConfig("webm"), null);
});

test("audio packet normalization drops flush padding and clips the final packet", () => {
  const packets = [
    { timestamp: 0, duration: 20_000 },
    { timestamp: 20_000, duration: 20_000 },
    { timestamp: 40_000, duration: 20_000 },
    { timestamp: 60_000, duration: 20_000 },
  ];
  assert.deepEqual(normalizeAudioPacketTiming(packets, 0.045), [
    { index: 0, timestamp: 0, duration: 20_000 },
    { index: 1, timestamp: 20_000, duration: 20_000 },
    { index: 2, timestamp: 40_000, duration: 5_000 },
  ]);
  assert.deepEqual(normalizeAudioPacketTiming(packets.slice(0, 2), 0.04), [
    { index: 0, timestamp: 0, duration: 20_000 },
    { index: 1, timestamp: 20_000, duration: 20_000 },
  ]);
});

test("audio packet normalization preserves an encoder timeline offset", () => {
  const normalized = normalizeAudioPacketTiming([
    { timestamp: -20_000, duration: 20_000 },
    { timestamp: 0, duration: 20_000 },
    { timestamp: 20_000, duration: 20_000 },
  ], 0.04);
  assert.equal(normalized[0].timestamp, 0);
  assert.equal(normalized.at(-1)!.timestamp + normalized.at(-1)!.duration, 40_000);
});

test("audio packet normalization canonicalizes only microsecond encoder rounding", () => {
  const normalized = normalizeAudioPacketTiming([
    { timestamp: 0, duration: 20_000 },
    { timestamp: 19_999, duration: 20_000 },
    { timestamp: 40_000, duration: 20_000 },
  ], 0.04);
  assert.deepEqual(normalized, [
    { index: 0, timestamp: 0, duration: 20_000 },
    { index: 1, timestamp: 20_000, duration: 20_000 },
  ]);
});

test("audio packet normalization rejects gaps, overlaps, reordering, and short tracks", () => {
  assert.throws(() => normalizeAudioPacketTiming([
    { timestamp: 0, duration: 10_000 },
    { timestamp: 20_000, duration: 20_000 },
  ], 0.04), /gap/);
  assert.throws(() => normalizeAudioPacketTiming([
    { timestamp: 0, duration: 20_000 },
    { timestamp: 10_000, duration: 20_000 },
    { timestamp: 30_000, duration: 10_000 },
  ], 0.04), /overlapping|reordered/);
  assert.throws(() => normalizeAudioPacketTiming([
    { timestamp: 20_000, duration: 20_000 },
    { timestamp: 0, duration: 20_000 },
  ], 0.04), /reordered/);
  assert.throws(() => normalizeAudioPacketTiming([
    { timestamp: 0, duration: 20_000 },
  ], 0.04), /exact scene duration/);
  assert.throws(() => normalizeAudioPacketTiming([], 12), /no usable packets/);
});
