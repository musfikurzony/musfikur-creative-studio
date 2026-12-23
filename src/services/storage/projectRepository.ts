import type { Project, ProjectSummary } from '@/core/project/schema';
import type { Micros } from '@/core/time/micros';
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

/** How a project was at some time. */
export interface ProjectVersion {
  savedAt: number;
  clips: number;
  duration: Micros;
}

/** Where projects live. IndexedDB today; optional cloud sync can implement the same interface later. */
export interface ProjectRepository {
  list(): Promise<ProjectList>;
  get(id: string): Promise<Project | undefined>;
  add(project: Project): Promise<void>;
  /** Reads, changes and writes in one transaction, so two tabs cannot overwrite each other's changes. */
  update(id: string, change: (project: Project) => Project): Promise<Project>;
  /** What `update` kept from time to time, newest first. */
  listVersions(id: string): Promise<ProjectVersion[]>;
  /** Makes a project what it was. How it is now becomes a version as well. */
  restoreVersion(id: string, savedAt: number): Promise<Project>;
  remove(id: string): Promise<void>;
}
