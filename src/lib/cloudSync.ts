import type { SupabaseClient, Session } from "@supabase/supabase-js";
import type { CloudPublicConfig, CloudUser } from "../../shared/cloud.ts";
import type { Project, ProjectTombstone } from "../types.ts";
import { commitLibrarySync } from "./librarySync.ts";
import type { LibrarySyncPlan } from "./librarySync.ts";
import { parseProject } from "./projects.ts";

let clientPromise: Promise<SupabaseClient> | null = null;
let clientConfigKey = "";

function requiredConfig(config: CloudPublicConfig): { url: string; key: string } {
  if (!config.configured || !config.url || !config.publishableKey) {
    throw new Error(config.setupError || "Cloud sync is not configured. Local mode remains available.");
  }
  return { url: config.url, key: config.publishableKey };
}

async function getClient(config: CloudPublicConfig): Promise<SupabaseClient> {
  const { url, key } = requiredConfig(config);
  const configKey = `${url}|${key}`;
  if (clientPromise && clientConfigKey === configKey) return clientPromise;
  const storageKey = `crevid:supabase-auth:v1:${new URL(url).origin}`;
  const pending = (async () => {
    const { createClient } = await import("@supabase/supabase-js");
    return createClient(url, key, {
      auth: {
        storageKey,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  })();
  clientPromise = pending;
  clientConfigKey = configKey;
  try {
    return await pending;
  } catch (error) {
    if (clientPromise === pending) {
      clientPromise = null;
      clientConfigKey = "";
    }
    throw error;
  }
}

function publicUser(session: Session | null): CloudUser | null {
  if (!session?.user) return null;
  return { id: session.user.id, email: session.user.email || "Signed-in user" };
}

function errorMessage(error: unknown, fallback: string): Error {
  const message = error instanceof Error ? error.message : "";
  return new Error(message ? `${fallback}: ${message.slice(0, 240)}` : fallback);
}

export function onCloudAuthStateChange(config: CloudPublicConfig, callback: (user: CloudUser | null) => void): () => void {
  let active = true;
  let unsubscribe: (() => void) | undefined;
  void getClient(config).then((supabase) => {
    if (!active) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) callback(publicUser(session));
    });
    unsubscribe = () => data.subscription.unsubscribe();
  }).catch(() => undefined);
  return () => {
    active = false;
    unsubscribe?.();
  };
}

export async function signInToCloud(config: CloudPublicConfig, email: string, password: string): Promise<CloudUser | null> {
  const supabase = await getClient(config);
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw errorMessage(error, "Sign-in failed");
  return publicUser(data.session);
}

export async function signUpForCloud(config: CloudPublicConfig, email: string, password: string): Promise<CloudUser | null> {
  const supabase = await getClient(config);
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
  if (error) throw errorMessage(error, "Account creation failed");
  return publicUser(data.session);
}

export async function signOutOfCloud(config: CloudPublicConfig): Promise<void> {
  const supabase = await getClient(config);
  const { error } = await supabase.auth.signOut();
  if (error) throw errorMessage(error, "Sign-out failed");
}

interface RemoteProjectRow {
  id: string;
  user_id: string;
  payload: unknown;
  updated_at: string;
}

interface RemoteTombstoneRow {
  id: string;
  user_id: string;
  deleted_at: string;
}

export async function syncCloudLibrary(
  config: CloudPublicConfig,
  localProjects: readonly Project[],
  localTombstones: readonly ProjectTombstone[],
): Promise<LibrarySyncPlan> {
  const supabase = await getClient(config);
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw errorMessage(sessionError, "Could not verify the cloud session");
  const user = publicUser(sessionData.session);
  if (!user) throw new Error("Sign in to Supabase before syncing. Your local library is unchanged.");
  return syncCloudLibraryWithClient(supabase, user, localProjects, localTombstones);
}

/** Authenticated adapter core, exported separately so owner scoping and writes can be mock-tested. */
export async function syncCloudLibraryWithClient(
  supabase: SupabaseClient,
  user: CloudUser,
  localProjects: readonly Project[],
  localTombstones: readonly ProjectTombstone[],
): Promise<LibrarySyncPlan> {
  const [projectResult, tombstoneResult] = await Promise.all([
    supabase.from("crevid_projects").select("id,user_id,payload,updated_at").eq("user_id", user.id).limit(100),
    supabase.from("crevid_project_tombstones").select("id,user_id,deleted_at").eq("user_id", user.id).limit(200),
  ]);
  if (projectResult.error) throw errorMessage(projectResult.error, "Could not read cloud projects");
  if (tombstoneResult.error) throw errorMessage(tombstoneResult.error, "Could not read cloud deletion history");

  const remoteProjects = (projectResult.data as RemoteProjectRow[]).map((row): Project => {
    if (row.user_id !== user.id || !row.payload || typeof row.payload !== "object" || Array.isArray(row.payload)) {
      throw new Error("Cloud returned an invalid project owner or payload; sync stopped");
    }
    const project = parseProject({ ...(row.payload as Record<string, unknown>), id: row.id, updatedAt: row.updated_at });
    if (!project) throw new Error(`Cloud project ${row.id} failed scene validation; sync stopped`);
    return project;
  });
  const remoteTombstones = (tombstoneResult.data as RemoteTombstoneRow[]).map((row): ProjectTombstone => {
    if (row.user_id !== user.id || typeof row.id !== "string" || !row.id || row.id.length > 128 || !Number.isFinite(Date.parse(row.deleted_at))) {
      throw new Error("Cloud returned an invalid deletion record; sync stopped");
    }
    return { id: row.id, deletedAt: row.deleted_at };
  });

  // Planning and validation finish before the first write, so invalid data cannot start writes.
  return commitLibrarySync(localProjects, remoteProjects, localTombstones, remoteTombstones, async (plan) => {
    // Publish winning records before deleting losers. If a later request fails, a
    // tombstone or newer edit already exists to prevent resurrection on the next sync.
    if (plan.tombstones.length) {
      const rows = plan.tombstones.map((tombstone) => ({
        id: tombstone.id,
        user_id: user.id,
        deleted_at: tombstone.deletedAt,
      }));
      const { error } = await supabase.from("crevid_project_tombstones").upsert(rows, { onConflict: "user_id,id" });
      if (error) throw errorMessage(error, "Could not upload deletion history");
    }
    if (plan.projects.length) {
      const rows = plan.projects.map((project) => ({
        id: project.id,
        user_id: user.id,
        payload: project,
        updated_at: project.updatedAt,
      }));
      const { error } = await supabase.from("crevid_projects").upsert(rows, { onConflict: "user_id,id" });
      if (error) throw errorMessage(error, "Could not upload projects");
    }
    if (plan.deleteProjectIds.length) {
      const { error } = await supabase.from("crevid_projects").delete().eq("user_id", user.id).in("id", plan.deleteProjectIds);
      if (error) throw errorMessage(error, "Could not apply cloud project deletions");
    }
    if (plan.deleteTombstoneIds.length) {
      const { error } = await supabase.from("crevid_project_tombstones").delete().eq("user_id", user.id).in("id", plan.deleteTombstoneIds);
      if (error) throw errorMessage(error, "Could not clear outdated deletion records");
    }
  });
}
