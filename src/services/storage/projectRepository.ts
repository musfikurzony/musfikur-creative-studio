import type { Project, ProjectSummary } from '@/core/project/schema';
import type { UnreadableReason } from '@/core/project/migrations';

export interface UnreadableProject {
  id: string;
  name: string;
  reason: UnreadableReason;
}

export interface ProjectList {
  projects: ProjectSummary[];
  /** Records that could not be opened. They are reported and left alone, never deleted. */
  unreadable: UnreadableProject[];
}

/** Where projects live. IndexedDB today; optional cloud sync can implement the same interface later. */
export interface ProjectRepository {
  list(): Promise<ProjectList>;
  get(id: string): Promise<Project | undefined>;
  add(project: Project): Promise<void>;
  /** Reads, changes and writes in one transaction, so two tabs cannot overwrite each other's changes. */
  update(id: string, change: (project: Project) => Project): Promise<Project>;
  remove(id: string): Promise<void>;
}

export class StorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'StorageError';
  }
}
