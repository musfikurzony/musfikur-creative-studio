import manifest from './models.json';

export type ModelId = keyof typeof manifest.models;

const CACHE = 'ai-models';

const partsOf = (id: ModelId, { path, bytes, sha256 }: { path: string; bytes: number; sha256: string }) =>
  Array.from({ length: Math.ceil(bytes / manifest.partBytes) }, (_, n) => `/models/${id}/${path.replaceAll('/', '-')}.${sha256.slice(0, 8)}.${n}`);

export const modelBytes = (id: ModelId): number => manifest.models[id].files.reduce((sum, { bytes }) => sum + bytes, 0);

/** Private windows of some browsers have no such storage. Models are then fetched each time. */
const openCache = async () => ('caches' in globalThis ? caches.open(CACHE).catch(() => undefined) : undefined);

async function check(file: Blob, sha256: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') === sha256;
}

/**
 * The files of a model by name. They come from this site, and stay on the device so that later uses start at once and
 * work without internet. What was downloaded is checked, because a broken model gives nonsense instead of an error.
 */
export async function loadModel(id: ModelId, onProgress: (fraction: number) => void): Promise<Map<string, Blob>> {
  const cache = await openCache();
  const total = modelBytes(id);
  const files = new Map<string, Blob>();
  let loaded = 0;
  for (const file of manifest.models[id].files) {
    const parts: Blob[] = [];
    const fetched: string[] = [];
    for (const url of partsOf(id, file)) {
      let response = await cache?.match(url);
      if (!response) {
        response = await fetch(url).catch(() => undefined);
        if (!response?.ok) throw new Error('The AI model couldn’t be downloaded. Check your internet connection and try again.');
        fetched.push(url);
      }
      const part = await response.blob();
      parts.push(part);
      loaded += part.size;
      onProgress(Math.min(1, loaded / total));
    }
    const whole = new Blob(parts);
    if (fetched.length > 0) {
      if (!(await check(whole, file.sha256))) throw new Error('The AI model arrived damaged. Try again.');
      const kept = partsOf(id, file);
      // Without room for it, the model still works this time.
      for (const url of fetched) await cache?.put(url, new Response(parts[kept.indexOf(url)])).catch(() => undefined);
    }
    files.set(file.path, whole);
  }
  return files;
}

const allParts = (id: ModelId) => manifest.models[id].files.flatMap((file) => partsOf(id, file));

export async function isStored(id: ModelId): Promise<boolean> {
  const cache = await openCache();
  const stored = new Set((await cache?.keys())?.map(({ url }) => new URL(url).pathname));
  return allParts(id).every((url) => stored.has(url));
}

/** Also removes older versions. */
export async function removeModels(): Promise<void> {
  if ('caches' in globalThis) await caches.delete(CACHE);
}
