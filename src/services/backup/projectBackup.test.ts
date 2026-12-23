// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addAssets } from '@/core/project/assets';
import { createProject } from '@/core/project/createProject';
import { defaultSettings } from '@/core/project/presets';
import { mp3Bytes, pngBytes, sampleItem } from '@/test/mediaSamples';
import { readBackup, writeBackup } from './projectBackup';

const song = sampleItem('song');
const picture = sampleItem('picture', { kind: 'image', mimeType: 'image/png', sizeBytes: pngBytes.length, duration: null });
const project = addAssets(createProject('Été', defaultSettings()), [song, picture]);
const backup = () =>
  writeBackup({
    project,
    media: [
      { item: song, file: new Blob([mp3Bytes]), thumbnail: null },
      { item: picture, file: new Blob([pngBytes]), thumbnail: new Blob(['thumb']) },
    ],
  });
const bytesOf = async (blob: Blob | null | undefined) => new Uint8Array(await (blob as Blob).arrayBuffer());

describe('project backup', () => {
  it('restores the project and every file exactly', async () => {
    const restored = await readBackup(backup());
    expect(restored.project).toEqual(project);
    expect(restored.media.map((entry) => entry.item)).toEqual([song, picture]);
    expect(await bytesOf(restored.media[0]?.file)).toEqual(mp3Bytes);
    expect(await bytesOf(restored.media[1]?.file)).toEqual(pngBytes);
    expect(await restored.media[1]?.thumbnail?.text()).toBe('thumb');
  });

  it('refuses other files', async () => {
    await expect(readBackup(new Blob(['hello, I am not a backup']))).rejects.toThrow('isn’t a Musfikur');
    await expect(readBackup(new Blob([]))).rejects.toThrow('isn’t a Musfikur');
  });

  it('refuses a backup cut short at any point', async () => {
    const whole = backup();
    for (let size = 12; size < whole.size; size += 7) {
      await expect(readBackup(whole.slice(0, size))).rejects.toThrow('incomplete or damaged');
    }
  });

  it('refuses content that is not the media it claims to be', async () => {
    const html = new Blob(['<script>']);
    const lying = writeBackup({ project, media: [{ item: { ...picture, sizeBytes: html.size }, file: html, thumbnail: null }] });
    await expect(readBackup(lying)).rejects.toThrow('incomplete or damaged');
  });
});
