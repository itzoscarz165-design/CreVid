import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createDemoScene } from "../shared/demo.ts";
import { reviewScene } from "../shared/quality.ts";
import type { Project } from "../src/types.ts";
import { getPublicCloudSettings } from "./cloudConfig.ts";
import { productionContentSecurityPolicy } from "./security.ts";
import { commitLibrarySync, planLibrarySync } from "../src/lib/librarySync.ts";
import { parseProject, readProjectTombstones, writeProjectTombstones } from "../src/lib/projects.ts";
import { syncCloudLibraryWithClient } from "../src/lib/cloudSync.ts";

const environmentKeys = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
const originalEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));

beforeEach(() => { for (const key of environmentKeys) delete process.env[key]; });
afterEach(() => {
  for (const key of environmentKeys) {
    const value = originalEnvironment.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function project(id: string, updatedAt: string, title = "Create a 12-second animation about CreVid Studio"): Project {
  const scene = { ...createDemoScene(title), title: title.slice(0, 64) };
  return {
    id,
    title: scene.title,
    prompt: `Prompt for ${id}`,
    scene,
    quality: reviewScene(scene),
    messages: [],
    mode: "demo",
    updatedAt,
  };
}

test("cloud config is optional and never requires a service-role key", () => {
  const empty = getPublicCloudSettings();
  assert.equal(empty.configured, false);
  assert.equal(empty.publishableKey, null);
  process.env.SUPABASE_URL = "https://project.supabase.co/";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
  const configured = getPublicCloudSettings();
  assert.equal(configured.configured, true);
  assert.equal(configured.url, "https://project.supabase.co");
  assert.equal(configured.publishableKey, "sb_publishable_example");
});

test("cloud config rejects insecure URLs and service-role secrets without disclosing them", () => {
  process.env.SUPABASE_URL = "http://project.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
  assert.match(getPublicCloudSettings().setupError || "", /HTTPS/);
  process.env.SUPABASE_URL = "https://project.supabase.co/path";
  assert.match(getPublicCloudSettings().setupError || "", /origin/);
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_secret_do-not-expose";
  const secret = getPublicCloudSettings();
  assert.equal(secret.configured, false);
  assert.equal(secret.publishableKey, null);
  assert.equal(JSON.stringify(secret).includes("do-not-expose"), false);

  const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
  process.env.SUPABASE_PUBLISHABLE_KEY = `eyJ.${payload}.signature`;
  const jwtSecret = getPublicCloudSettings();
  assert.equal(jwtSecret.configured, false);
  assert.match(jwtSecret.setupError || "", /service-role/);
});

test("production CSP adds only the validated Supabase origin and preserves guards", () => {
  const local = productionContentSecurityPolicy(null);
  assert.match(local, /connect-src 'self';/);
  assert.doesNotMatch(local, /connect-src[^;]*\*/);
  const cloud = productionContentSecurityPolicy("https://project.supabase.co");
  assert.match(cloud, /connect-src 'self' https:\/\/project\.supabase\.co;/);
  assert.match(cloud, /script-src 'self';/);
  assert.doesNotMatch(cloud, /unsafe-eval/);
  assert.match(cloud, /frame-ancestors 'self' https:\/\/\*\.e2b\.app/);
});

test("sync uses the newest project and uploads remote-only work", () => {
  const older = project("same", "2026-01-01T00:00:00Z", "Older title");
  const newer = project("same", "2026-02-01T00:00:00Z", "Newer title");
  const remoteOnly = project("remote", "2026-01-15T00:00:00Z", "Remote title");
  const plan = planLibrarySync([older], [newer, remoteOnly], [], []);
  assert.deepEqual(plan.projects.map((item) => item.id).sort(), ["remote", "same"]);
  assert.equal(plan.projects.find((item) => item.id === "same")?.updatedAt, newer.updatedAt);
  assert.deepEqual(plan.deleteProjectIds, []);
});

test("new deletion tombstones remove projects instead of resurrecting them", () => {
  const existing = project("scene", "2026-01-01T00:00:00Z");
  const plan = planLibrarySync([existing], [existing], [], [{ id: "scene", deletedAt: "2026-02-01T00:00:00Z" }]);
  assert.equal(plan.projects.length, 0);
  assert.deepEqual(plan.tombstones, [{ id: "scene", deletedAt: "2026-02-01T00:00:00Z" }]);
  assert.deepEqual(plan.deleteProjectIds, ["scene"]);
});

test("a newer edit wins over an older tombstone and clears that tombstone", () => {
  const edited = project("scene", "2026-03-01T00:00:00Z");
  const plan = planLibrarySync([edited], [], [], [{ id: "scene", deletedAt: "2026-02-01T00:00:00Z" }]);
  assert.equal(plan.projects[0].id, "scene");
  assert.equal(plan.tombstones.length, 0);
  assert.deepEqual(plan.deleteTombstoneIds, ["scene"]);
  const tied = planLibrarySync([project("scene", "2026-02-01T00:00:00Z")], [], [], [{ id: "scene", deletedAt: "2026-02-01T00:00:00Z" }]);
  assert.equal(tied.projects.length, 0, "Deletion wins an exact timestamp tie");
});

test("same-timestamp project conflicts resolve identically on both devices", () => {
  const left = project("scene", "2026-01-01T00:00:00Z", "Left title");
  const right = project("scene", "2026-01-01T00:00:00Z", "Right title");
  const first = planLibrarySync([left], [right], [], []);
  const second = planLibrarySync([right], [left], [], []);
  assert.equal(JSON.stringify(first.projects), JSON.stringify(second.projects));
});

test("mocked cloud commit validates before writing and propagates adapter failure", async () => {
  const local = Array.from({ length: 9 }, (_, index) => project(`scene-${index}`, "2026-01-01T00:00:00Z"));
  let writes = 0;
  await assert.rejects(commitLibrarySync(local, [], [], [], async () => { writes += 1; }), /eight-project|eight|8-project/);
  assert.equal(writes, 0);

  const valid = [project("scene", "2026-01-01T00:00:00Z")];
  let captured = "";
  const result = await commitLibrarySync(valid, [], [], [], async (plan) => {
    writes += 1;
    captured = JSON.stringify(plan);
  });
  assert.equal(result.projects.length, 1);
  assert.equal(writes, 1);
  assert.equal(captured.includes("apiKey"), false);
  await assert.rejects(commitLibrarySync(valid, [], [], [], async () => { throw new Error("Mock cloud offline"); }), /Mock cloud offline/);
});

interface MockOperation {
  table: string;
  operation: string;
  filters: Array<[string, unknown]>;
  ids?: string[];
  rows?: Array<Record<string, unknown>>;
}

function mockSupabase(projectRows: Array<Record<string, unknown>>, tombstoneRows: Array<Record<string, unknown>>) {
  const operations: MockOperation[] = [];
  const client = {
    from(table: string) {
      const state: MockOperation = { table, operation: "select", filters: [] };
      const builder = {
        select() { return builder; },
        eq(column: string, value: unknown) { state.filters.push([column, value]); return builder; },
        limit() { return builder; },
        in(_column: string, ids: string[]) { state.ids = ids; return builder; },
        delete() { state.operation = "delete"; return builder; },
        upsert(rows: Array<Record<string, unknown>>) {
          state.operation = "upsert";
          state.rows = rows;
          operations.push(state);
          return Promise.resolve({ error: null });
        },
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          operations.push(state);
          const data = state.operation === "select"
            ? state.table === "crevid_projects" ? projectRows : tombstoneRows
            : null;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
  return { client, operations };
}

test("mocked Supabase adapter scopes every read/delete to the owner and uploads merged rows", async () => {
  const owner = { id: "owner", email: "owner@example.com" };
  const local = project("local", "2026-02-01T00:00:00Z");
  const remoteOnly = project("remote", "2026-01-01T00:00:00Z");
  const deleted = project("deleted", "2026-01-01T00:00:00Z");
  const row = (item: Project) => ({ id: item.id, user_id: owner.id, payload: item, updated_at: item.updatedAt });
  const { client, operations } = mockSupabase([row(remoteOnly), row(deleted)], []);
  const plan = await syncCloudLibraryWithClient(client, owner, [local], [{ id: "deleted", deletedAt: "2026-03-01T00:00:00Z" }]);
  assert.deepEqual(plan.projects.map((item) => item.id).sort(), ["local", "remote"]);
  assert.deepEqual(plan.deleteProjectIds, ["deleted"]);
  assert.deepEqual(operations.map((item) => item.operation), ["select", "select", "upsert", "upsert", "delete"]);
  const tombstoneUploadIndex = operations.findIndex((item) => item.operation === "upsert" && item.table === "crevid_project_tombstones");
  const projectDeleteIndex = operations.findIndex((item) => item.operation === "delete" && item.table === "crevid_projects");
  assert.ok(tombstoneUploadIndex >= 0 && tombstoneUploadIndex < projectDeleteIndex, "Winning tombstones are published before project deletion");
  for (const operation of operations) {
    if (operation.operation !== "upsert") assert.ok(operation.filters.some(([column, value]) => column === "user_id" && value === owner.id));
    for (const uploaded of operation.rows || []) assert.equal(uploaded.user_id, owner.id);
  }
  const deletion = operations.find((item) => item.operation === "delete");
  assert.deepEqual(deletion?.ids, ["deleted"]);
  const projectUpload = operations.find((item) => item.operation === "upsert" && item.table === "crevid_projects");
  assert.equal(JSON.stringify(projectUpload?.rows).includes("service_role"), false);
});

test("mocked Supabase adapter rejects a wrong-owner row before any write", async () => {
  const owner = { id: "owner", email: "owner@example.com" };
  const foreign = project("foreign", "2026-01-01T00:00:00Z");
  const { client, operations } = mockSupabase([{ id: foreign.id, user_id: "someone-else", payload: foreign, updated_at: foreign.updatedAt }], []);
  await assert.rejects(syncCloudLibraryWithClient(client, owner, [], []), /invalid project owner/);
  assert.equal(operations.some((item) => item.operation !== "select"), false);
});

test("untrusted project payloads are revalidated and stripped of extra secrets", () => {
  const base = project("scene", "2026-01-01T00:00:00Z");
  const parsed = parseProject({
    ...base,
    apiKey: "do-not-store",
    quality: { status: "passed", score: 100 },
    messages: [{ id: "message", role: "user", content: "Hello", createdAt: "2026-01-01T00:00:00Z", apiKey: "do-not-store" }],
  });
  assert.ok(parsed);
  assert.equal(parsed.quality.status, "passed");
  assert.equal(JSON.stringify(parsed).includes("do-not-store"), false);
  assert.equal(parseProject({ ...base, scene: { ...base.scene, title: "x" } }), null);
  assert.equal(parseProject({ ...base, updatedAt: "not-a-time" }), null, "Cloud and newly validated data reject invalid timestamps");
  assert.ok(parseProject({ ...base, updatedAt: "not-a-time" }, true), "Legacy local records may retain the migration fallback");
});

test("tombstone storage keeps the newest 200 records and reports write failures", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map<string, string>();
  let fail = false;
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { if (fail) throw new Error("Quota exceeded"); values.set(key, String(value)); },
    removeItem: (key: string) => { values.delete(key); },
  } as Storage;
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  try {
    const tombstones = Array.from({ length: 201 }, (_, index) => ({
      id: `scene-${index}`,
      deletedAt: new Date(Date.parse("2026-01-01T00:00:00Z") + index * 1000).toISOString(),
    }));
    assert.equal(writeProjectTombstones(tombstones), true);
    const stored = readProjectTombstones();
    assert.equal(stored.length, 200);
    assert.equal(stored.some((item) => item.id === "scene-200"), true);
    assert.equal(stored.some((item) => item.id === "scene-0"), false);
    fail = true;
    assert.equal(writeProjectTombstones(tombstones), false);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
