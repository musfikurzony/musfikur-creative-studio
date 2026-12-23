// Fetches the models of the AI Studio into public/models, so that visitors get them from this site and nowhere else.
// They are too large for the repository. Does nothing when they are there already.
//   node scripts/models.mjs             stops with an error when a model cannot be fetched
//   node scripts/models.mjs --optional  only warns, so that everything else can still be used
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const { partBytes, models } = JSON.parse(await readFile('src/services/ai/models.json', 'utf8'));

async function fetchFile(url, bytes, sha256) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length !== bytes || createHash('sha256').update(data).digest('hex') !== sha256) throw new Error('The file is not the expected one');
      return data;
    } catch (error) {
      if (attempt === 3) throw new Error(`${url}: ${error.cause?.message ?? error.message}`);
    }
  }
}

try {
  for (const [id, { source, revision, files }] of Object.entries(models)) {
    for (const { path, bytes, sha256 } of files) {
      // The name holds the content, so a changed model can never be mixed up with an old one.
      const base = join('public/models', id, `${path.replaceAll('/', '-')}.${sha256.slice(0, 8)}`);
      const parts = Array.from({ length: Math.ceil(bytes / partBytes) }, (_, n) => ({ name: `${base}.${n}`, from: n * partBytes, to: Math.min(bytes, (n + 1) * partBytes) }));
      const there = await Promise.all(parts.map(async ({ name, from, to }) => existsSync(name) && (await stat(name)).size === to - from));
      if (there.every(Boolean)) continue;
      console.log(`Fetching ${id}/${path} (${(bytes / 1e6).toFixed(1)} MB)`);
      const data = await fetchFile(`https://huggingface.co/${source}/resolve/${revision}/${path}`, bytes, sha256);
      await mkdir(dirname(base), { recursive: true });
      for (const { name, from, to } of parts) {
        await writeFile(`${name}.tmp`, data.subarray(from, to));
        await rename(`${name}.tmp`, name);
      }
    }
  }
} catch (error) {
  if (!process.argv.includes('--optional')) throw error;
  console.warn(`\nThe AI models could not be fetched. Everything else works without them.\n${error.message}\n`);
}
