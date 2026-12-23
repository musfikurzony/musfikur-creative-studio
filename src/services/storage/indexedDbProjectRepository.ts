import { parseProject, UnreadableProjectError } from '@/core/project/migrations';
import { projectSchema, toSummary, type Project } from '@/core/project/schema';
import type { StudioDatabase } from './database';
import { StorageError } from './errors';
import type { ProjectList, ProjectRepository } from './projectRepository';

const textField = (record: unknown, key: string): string => {
  const value = (record as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' ? value : '';
};

export function createIndexedDbProjectRepository({ run }: StudioDatabase): ProjectRepository {
  return {
    list: () =>
      run(async (db) => {
        const result: ProjectList = { projects: [], unreadable: [] };
        for (const record of await db.getAll('projects')) {
          try {
            result.projects.push(toSummary(parseProject(record)));
          } catch (error) {
            result.unreadable.push({
              id: textField(record, 'id'),
              name: textField(record, 'name') || 'Unnamed project',
              reason: error instanceof UnreadableProjectError ? error.reason : 'damaged',
            });
          }
        }
        return result;
      }),

    get: (id) =>
      run(async (db) => {
        const record = await db.get('projects', id);
        return record === undefined ? undefined : parseProject(record);
      }),

    add: (project) =>
      run(async (db) => {
        await db.add('projects', project);
      }),

    update: (id, change) =>
      run(async (db) => {
        const tx = db.transaction('projects', 'readwrite');
        try {
          const record = await tx.store.get(id);
          if (record === undefined) throw new StorageError('This project no longer exists on this device.');
          const before = parseProject(record);
          const after: Project = projectSchema.parse({
            ...change(before),
            id,
            revision: before.revision + 1,
            updatedAt: Date.now(),
          });
          await tx.store.put(after);
          await tx.done;
          return after;
        } catch (error) {
          tx.done.catch(() => undefined);
          try {
            tx.abort();
          } catch {
            // Already finished or aborted by the browser.
          }
          throw error;
        }
      }),

    remove: (id) => run((db) => db.delete('projects', id)),
  };
}
