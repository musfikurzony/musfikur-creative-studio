import { planSync, type RemoteProject } from '@/core/cloud/plan';
import { duplicateProject, uniqueName } from '@/core/project/createProject';
import type { Project } from '@/core/project/schema';
import type { ProjectRepository } from '../storage/projectRepository';
import type { SyncRepository } from '../storage/syncRepository';
import { CloudError, OfflineError, type CloudProjects } from './client';
import { packProject, unpackProject } from './pack';

interface Options {
  userId: string;
  cloud: CloudProjects;
  storage: SyncRepository;
  projects: Pick<ProjectRepository, 'get' | 'list'>;
  /** The project on screen, which must not disappear or change at a bad moment. */
  open: { id: string; canChange: boolean } | undefined;
}

export interface SyncResult {
  /** Projects on this device that are different now. */
  changed: string[];
  /** Names of the copies made because a project was changed in two places. */
  copies: string[];
  problems: { name: string; message: string }[];
  /** How many projects on this device belong to another account. */
  foreign: number;
  /** Something changed while this was running, so it should run again. */
  again: boolean;
}

/** Whether two projects are the same apart from counters and the last export settings. */
const isSame = (a: Project, b: Project) => {
  const strip = (project: Project) => JSON.stringify({ ...project, revision: 0, updatedAt: 0, createdAt: 0, exportSettings: null });
  return strip(a) === strip(b);
};

/** Brings the projects on this device and in the account together, one after another. */
export async function syncProjects({ userId, cloud, storage, projects, open }: Options): Promise<SyncResult> {
  const result: SyncResult = { changed: [], copies: [], problems: [], foreign: 0, again: false };
  // The cloud first: what changes here after this only makes a project look newer.
  const remotes = new Map((await cloud.list()).map((remote) => [remote.id, remote]));
  const { revisions, records } = await storage.getState();
  const recordOf = new Map(records.map((record) => [record.id, record]));

  async function upload(id: string, version: number) {
    const project = await projects.get(id);
    if (!project) return void (result.again = true);
    const next = await cloud.put(id, version, await packProject(project));
    await storage.saveRecord({ id, userId, version: next, revision: project.revision });
  }

  async function download(id: string, localRevision: number | undefined) {
    if (open?.id === id && !open.canChange) return;
    const { version, data } = await cloud.get(id);
    if (await storage.replace(await unpackProject(data, id), localRevision, userId, version)) result.changed.push(id);
    else result.again = true;
  }

  /** Changed in both places. This device keeps its own, and the other one becomes a project beside it. */
  async function settle(id: string) {
    const [local, remote] = [await projects.get(id), await cloud.get(id)];
    if (!local) return void (result.again = true);
    const other = await unpackProject(remote.data, id);
    if (isSame(local, other)) return storage.saveRecord({ id, userId, version: remote.version, revision: local.revision });
    const names = (await projects.list()).projects.map(({ name }) => name);
    const suffix = ' (other device)';
    const copy = duplicateProject(other, uniqueName(other.name.slice(0, 60) + suffix, names));
    await storage.keepBoth(copy, { id, userId, version: remote.version, revision: -1 });
    result.copies.push(copy.name);
    result.changed.push(copy.id);
    await upload(id, remote.version);
    // The copy is new, so it goes to the account in the next round.
    result.again = true;
  }

  async function handle(id: string, remote: RemoteProject | undefined) {
    const [localRevision, record] = [revisions.get(id), recordOf.get(id)];
    switch (planSync(localRevision, record, remote)) {
      case 'upload':
        return upload(id, remote?.version ?? 0);
      case 'download':
        return download(id, localRevision);
      case 'conflict':
        return settle(id);
      case 'delete-remote':
        await cloud.remove(id, remote?.version ?? 0);
        return storage.forget(id);
      case 'delete-local':
        // Stays until it is closed.
        if (open?.id === id || localRevision === undefined) return;
        if (await storage.remove(id, localRevision)) result.changed.push(id);
        else result.again = true;
        return;
      case 'forget':
        return storage.forget(id);
      case 'nothing':
    }
  }

  for (const id of new Set([...revisions.keys(), ...recordOf.keys(), ...remotes.keys()])) {
    const record = recordOf.get(id);
    if (record && record.userId !== userId) {
      if (revisions.has(id)) result.foreign += 1;
      continue;
    }
    try {
      await handle(id, remotes.get(id));
    } catch (error) {
      if (error instanceof OfflineError || (error instanceof CloudError && error.code === 'signed-out')) throw error;
      if (error instanceof CloudError && ['changed-elsewhere', 'not-found'].includes(error.code)) {
        result.again = true;
        continue;
      }
      // One project that cannot be synced does not hold up the others.
      const local = await projects.get(id).catch(() => undefined);
      result.problems.push({ name: local?.name ?? 'A project', message: error instanceof Error ? error.message : 'It couldn’t be synced.' });
    }
  }
  return result;
}
