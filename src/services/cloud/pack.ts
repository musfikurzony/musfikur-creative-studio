import { parseProject, UnreadableProjectError } from '@/core/project/migrations';
import type { Project } from '@/core/project/schema';

const through = (bytes: BlobPart, transform: GenericTransformStream) =>
  new Response(new Blob([bytes]).stream().pipeThrough(transform as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>));

/** A project as compressed text. */
export async function packProject(project: Project): Promise<string> {
  const bytes = new Uint8Array(await through(JSON.stringify(project), new CompressionStream('gzip')).arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

/** Checked just like a file from someone else, and brought up to date. */
export async function unpackProject(data: string, id: string): Promise<Project> {
  let raw: unknown;
  try {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    raw = await through(bytes, new DecompressionStream('gzip')).json();
  } catch (error) {
    throw new UnreadableProjectError('damaged', { cause: error });
  }
  const project = parseProject(raw);
  if (project.id !== id) throw new UnreadableProjectError('damaged');
  return project;
}
