/** What this device remembers about a project after syncing it. */
export interface SyncRecord {
  id: string;
  userId: string;
  /** The version in the account that this device has seen. */
  version: number;
  /** The revision of the project on this device that was the same as that version. */
  revision: number;
}

export interface RemoteProject {
  id: string;
  version: number;
  deleted: boolean;
}

export type SyncStep = 'nothing' | 'upload' | 'download' | 'conflict' | 'delete-remote' | 'delete-local' | 'forget';

/**
 * What to do with one project. `localRevision` is undefined when it is not on this device.
 * When a change meets a deletion, the change wins, so that work is never lost.
 */
export function planSync(localRevision: number | undefined, record: SyncRecord | undefined, remote: RemoteProject | undefined): SyncStep {
  if (localRevision === undefined) {
    if (!remote || remote.deleted) return record ? 'forget' : 'nothing';
    // It was deleted here, unless someone went on with it elsewhere.
    return record && record.version === remote.version ? 'delete-remote' : 'download';
  }
  if (!remote) return 'upload';
  if (!record) return remote.deleted ? 'upload' : 'conflict';
  const changedHere = localRevision !== record.revision;
  const changedThere = remote.version !== record.version;
  if (remote.deleted) return changedHere || !changedThere ? 'upload' : 'delete-local';
  if (changedHere && changedThere) return 'conflict';
  if (changedHere) return 'upload';
  return changedThere ? 'download' : 'nothing';
}
