// Collects the license of every library that is part of the app into public/licenses.txt. Runs before each build.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const sections = ['Musfikur Creative Studio uses these open-source libraries.\nThe source code of each one is available from its address below.'];

/** License files of a package, including those of code built into it, such as LAME. */
const licenseFiles = (folder) =>
  readdirSync(folder)
    .sort()
    .flatMap((name) => {
      const path = join(folder, name);
      if (name === 'licenses') return readdirSync(path, { recursive: true }).sort().map((inner) => join(path, inner)).filter((inner) => statSync(inner).isFile());
      return /^(licen[cs]e|copying|notice)/i.test(name) && statSync(path).isFile() ? [path] : [];
    });

for (const [folder, { dev, devOptional, optional }] of Object.entries(packages).sort(([a], [b]) => (a < b ? -1 : 1))) {
  if (!folder || dev || devOptional || optional) continue;
  const { name, version, license, repository, homepage } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const address = (typeof repository === 'string' ? repository : repository?.url) ?? homepage ?? `https://www.npmjs.com/package/${name}`;
  const texts = licenseFiles(folder).map((path) => readFileSync(path, 'utf8').trim());
  sections.push([`${name} ${version} (${license})`, address.replace(/^git\+/, ''), ...texts].join('\n\n'));
}
// The AI models are not packages. Both are under the Apache License 2.0, whose text comes with transformers.js.
const { models } = JSON.parse(readFileSync('src/services/ai/models.json', 'utf8'));
const apache = licenseFiles('node_modules/@huggingface/transformers').map((path) => readFileSync(path, 'utf8').trim());
for (const { name, license, source, revision } of Object.values(models)) sections.push([`AI model: ${name} (${license})`, `https://huggingface.co/${source}/tree/${revision}`, ...apache].join('\n\n'));
writeFileSync('public/licenses.txt', sections.join(`\n\n${'='.repeat(80)}\n\n`) + '\n');
