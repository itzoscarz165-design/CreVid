import type { Project, ProjectTombstone } from "../types.ts";
import { LOCAL_PROJECT_LIMIT } from "./projects.ts";

export interface LibrarySyncPlan {
  projects: Project[];
  tombstones: ProjectTombstone[];
  deleteProjectIds: string[];
  deleteTombstoneIds: string[];
}

function timestamp(value: string, label: string): number {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid ${label} timestamp`);
  return parsed;
}

function projectMap(projects: readonly Project[], label: string): Map<string, Project> {
  const map = new Map<string, Project>();
  for (const project of projects) {
    if (map.has(project.id)) throw new Error(`Duplicate ${label} project ID: ${project.id}`);
    timestamp(project.updatedAt, `${label} project`);
    map.set(project.id, project);
  }
  return map;
}

function tombstoneMap(tombstones: readonly ProjectTombstone[], label: string): Map<string, ProjectTombstone> {
  const map = new Map<string, ProjectTombstone>();
  for (const tombstone of tombstones) {
    if (map.has(tombstone.id)) throw new Error(`Duplicate ${label} tombstone ID: ${tombstone.id}`);
    timestamp(tombstone.deletedAt, `${label} tombstone`);
    map.set(tombstone.id, tombstone);
  }
  return map;
}

function compareProjects(left: Project, right: Project): number {
  const timeDifference = Date.parse(left.updatedAt) - Date.parse(right.updatedAt);
  if (timeDifference !== 0) return timeDifference;
  // A deterministic content tie-break prevents two devices ping-ponging at the same timestamp.
  const leftContent = JSON.stringify({ ...left, quality: null });
  const rightContent = JSON.stringify({ ...right, quality: null });
  return leftContent === rightContent ? 0 : leftContent > rightContent ? 1 : -1;
}

/** Last-write-wins for projects and deletions; deletion wins an exact project/delete timestamp tie. */
export function planLibrarySync(
  localProjects: readonly Project[],
  remoteProjects: readonly Project[],
  localTombstones: readonly ProjectTombstone[],
  remoteTombstones: readonly ProjectTombstone[],
): LibrarySyncPlan {
  const local = projectMap(localProjects, "local");
  const remote = projectMap(remoteProjects, "remote");
  const localDeleted = tombstoneMap(localTombstones, "local");
  const remoteDeleted = tombstoneMap(remoteTombstones, "remote");
  const ids = new Set([...local.keys(), ...remote.keys(), ...localDeleted.keys(), ...remoteDeleted.keys()]);
  const projects = new Map<string, Project>();
  const tombstones = new Map<string, ProjectTombstone>();

  for (const id of [...ids].sort()) {
    const localProject = local.get(id);
    const remoteProject = remote.get(id);
    let project = localProject && remoteProject
      ? compareProjects(localProject, remoteProject) >= 0 ? localProject : remoteProject
      : localProject || remoteProject;
    const localTombstone = localDeleted.get(id);
    const remoteTombstone = remoteDeleted.get(id);
    let tombstone = localTombstone && remoteTombstone
      ? Date.parse(localTombstone.deletedAt) >= Date.parse(remoteTombstone.deletedAt) ? localTombstone : remoteTombstone
      : localTombstone || remoteTombstone;

    if (project && tombstone) {
      const projectTime = Date.parse(project.updatedAt);
      const deletedTime = Date.parse(tombstone.deletedAt);
      if (deletedTime >= projectTime) project = undefined;
      else tombstone = undefined;
    }
    if (project) projects.set(id, project);
    if (tombstone) tombstones.set(id, tombstone);
  }

  if (projects.size > LOCAL_PROJECT_LIMIT) {
    throw new Error(`Cloud merge would exceed the ${LOCAL_PROJECT_LIMIT}-project library limit. Delete a local project before syncing; no changes were applied.`);
  }
  if (tombstones.size > 200) throw new Error("Cloud deletion history exceeds 200 records. No changes were applied.");

  return {
    projects: [...projects.values()].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt) || left.id.localeCompare(right.id)),
    tombstones: [...tombstones.values()].sort((left, right) => Date.parse(right.deletedAt) - Date.parse(left.deletedAt) || left.id.localeCompare(right.id)),
    deleteProjectIds: [...remote.keys()].filter((id) => !projects.has(id)).sort(),
    deleteTombstoneIds: [...remoteDeleted.keys()].filter((id) => !tombstones.has(id)).sort(),
  };
}

/** Validate and plan before invoking the cloud adapter; a failed commit is returned to the caller. */
export async function commitLibrarySync(
  localProjects: readonly Project[],
  remoteProjects: readonly Project[],
  localTombstones: readonly ProjectTombstone[],
  remoteTombstones: readonly ProjectTombstone[],
  commit: (plan: LibrarySyncPlan) => Promise<void>,
): Promise<LibrarySyncPlan> {
  const plan = planLibrarySync(localProjects, remoteProjects, localTombstones, remoteTombstones);
  await commit(plan);
  return plan;
}
