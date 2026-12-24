// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { planSync } from '@/core/cloud/plan';
import { addAssets } from '@/core/project/assets';
import { createProject } from '@/core/project/createProject';
import { defaultSettings } from '@/core/project/presets';
import { appendAudioClip } from '@/core/timeline/edit';
import { createDatabase } from '@/services/storage/database';
import { createIndexedDbProjectRepository } from '@/services/storage/indexedDbProjectRepository';
import { createSyncRepository } from '@/services/storage/syncRepository';
import { sampleItem } from '@/test/mediaSamples';
import { CloudError, OfflineError, type CloudProjects } from './client';
import { packProject, unpackProject } from './pack';
import { cleanName, createRecoveryCode, isValidName, passwordKey, recoveryKey } from './secrets';
import { syncProjects } from './syncProjects';

let counter = 0;
let cloud: CloudProjects & { rows: Map<string, { version: number; data: string | undefined }> };

/** Follows the same rules as server/api.ts. */
const createCloud = (): typeof cloud => {
  const rows: typeof cloud.rows = new Map();
  const change = (id: string, base: number, data: string | undefined) => {
    if ((rows.get(id)?.version ?? 0) !== base) throw new CloudError('changed-elsewhere');
    rows.set(id, { version: base + 1, data });
    return base + 1;
  };
  return {
    rows,
    list: async () => [...rows].map(([id, { version, data }]) => ({ id, version, deleted: data === undefined })),
    get: async (id) => {
      const row = rows.get(id);
      if (row?.data === undefined) throw new CloudError('not-found');
      return { version: row.version, data: row.data };
    },
    put: async (id, base, data) => change(id, base, data),
    remove: async (id, base) => void change(id, base, undefined),
  };
};

function createDevice(userId = 'me') {
  const database = createDatabase(`sync-${counter++}`);
  const [projects, storage] = [createIndexedDbProjectRepository(database), createSyncRepository(database)];
  const once = (open?: { id: string; canChange: boolean }) => syncProjects({ userId, cloud, storage, projects, open });
  return {
    projects,
    storage,
    once,
    async sync() {
      const copies: string[] = [];
      for (let round = 0; round < 4; round++) {
        const result = await once();
        expect(result.problems).toEqual([]);
        copies.push(...result.copies);
        if (!result.again) return copies;
      }
      throw new Error('It never settles.');
    },
    rename: (id: string, name: string) => projects.update(id, (project) => ({ ...project, name })),
    names: async () => (await projects.list()).projects.map(({ name }) => name).sort(),
  };
}

const film = (name = 'Film') => appendAudioClip(addAssets(createProject(name, defaultSettings()), [sampleItem('song')]), 'song').project;

let laptop: ReturnType<typeof createDevice>;
let phone: ReturnType<typeof createDevice>;
beforeEach(() => {
  cloud = createCloud();
  laptop = createDevice();
  phone = createDevice();
});

describe('syncing two devices', () => {
  it('brings new projects and later changes to the other one', async () => {
    const project = film();
    await laptop.projects.add(project);
    await phone.projects.add(createProject('Song', defaultSettings()));
    await laptop.sync();
    await phone.sync();
    await laptop.sync();
    expect([await laptop.names(), await phone.names()]).toEqual([['Film', 'Song'], ['Film', 'Song']]);
    expect((await phone.projects.get(project.id))?.clips).toEqual(project.clips);

    await phone.rename(project.id, 'Better film');
    await phone.sync();
    await laptop.sync();
    expect(await laptop.names()).toEqual(['Better film', 'Song']);
    // How it was is kept there, as if it had been edited on this device.
    expect(await laptop.projects.listVersions(project.id)).toHaveLength(1);
  });

  it('sends nothing when nothing changed', async () => {
    await laptop.projects.add(film());
    await laptop.sync();
    await phone.sync();
    const before = [...cloud.rows.values()].map(({ version }) => version);
    await laptop.sync();
    await phone.sync();
    expect([...cloud.rows.values()].map(({ version }) => version)).toEqual(before);
  });

  it('keeps both when a project was changed in two places', async () => {
    const project = film();
    await laptop.projects.add(project);
    await laptop.sync();
    await phone.sync();
    await laptop.rename(project.id, 'From the laptop');
    await phone.rename(project.id, 'From the phone');
    await laptop.sync();
    expect(await phone.sync()).toEqual(['From the laptop (other device)']);
    await laptop.sync();
    const both = ['From the laptop (other device)', 'From the phone'];
    expect([await laptop.names(), await phone.names()]).toEqual([both, both]);
    expect(cloud.rows.size).toBe(2);
  });

  it('makes no copy when both ended up the same', async () => {
    const project = film();
    await laptop.projects.add(project);
    await laptop.sync();
    await phone.sync();
    for (const device of [laptop, phone]) await device.rename(project.id, 'Same');
    await laptop.sync();
    expect(await phone.sync()).toEqual([]);
    expect(cloud.rows.size).toBe(1);
  });

  it('goes on after an answer from the cloud was lost', async () => {
    const project = film();
    await laptop.projects.add(project);
    const { put } = cloud;
    cloud.put = async (...input) => {
      await put(...input);
      throw new OfflineError();
    };
    await expect(laptop.sync()).rejects.toThrow(OfflineError);
    cloud.put = put;
    expect(await laptop.sync()).toEqual([]);
    expect(cloud.rows.get(project.id)?.version).toBe(1);
  });

  it('deletes everywhere, but never what someone went on with', async () => {
    const [gone, kept] = [film('Gone'), film('Kept')];
    for (const project of [gone, kept]) await laptop.projects.add(project);
    await laptop.sync();
    await phone.sync();
    for (const { id } of [gone, kept]) await laptop.projects.remove(id);
    await phone.rename(kept.id, 'Kept and changed');
    await laptop.sync();
    await phone.sync();
    await laptop.sync();
    expect([await laptop.names(), await phone.names()]).toEqual([['Kept and changed'], ['Kept and changed']]);
  });

  it('brings back a project that changed elsewhere before the deletion was synced', async () => {
    const project = film();
    await laptop.projects.add(project);
    await laptop.sync();
    await phone.sync();
    await phone.rename(project.id, 'Newer');
    await phone.sync();
    await laptop.projects.remove(project.id);
    await laptop.sync();
    expect(await laptop.names()).toEqual(['Newer']);
  });

  it('leaves the project on screen alone while it is busy, and never deletes it', async () => {
    const project = film();
    await laptop.projects.add(project);
    await laptop.sync();
    await phone.sync();
    await laptop.rename(project.id, 'Newer');
    await laptop.sync();
    await phone.once({ id: project.id, canChange: false });
    expect(await phone.names()).toEqual(['Film']);
    await phone.once({ id: project.id, canChange: true });
    expect(await phone.names()).toEqual(['Newer']);
    await laptop.projects.remove(project.id);
    await laptop.sync();
    await phone.once({ id: project.id, canChange: true });
    expect(await phone.names()).toEqual(['Newer']);
    await phone.once();
    expect(await phone.names()).toEqual([]);
  });

  it('does not write over an edit made while downloading', async () => {
    const project = film();
    await laptop.projects.add(project);
    await laptop.sync();
    await phone.sync();
    await laptop.rename(project.id, 'Laptop');
    await laptop.sync();
    const { get } = cloud;
    cloud.get = async (id) => {
      cloud.get = get;
      await phone.rename(id, 'Phone');
      return get(id);
    };
    await phone.sync();
    expect(await phone.names()).toEqual(['Laptop (other device)', 'Phone']);
  });

  it('does not give the projects of one account to another', async () => {
    const project = film();
    await laptop.projects.add(project);
    await laptop.sync();
    const own = cloud;
    cloud = createCloud();
    const shared = { userId: 'someone else', cloud, storage: laptop.storage, projects: laptop.projects, open: undefined };
    expect((await syncProjects(shared)).foreign).toBe(1);
    expect(cloud.rows.size).toBe(0);
    await laptop.storage.forgetAccounts((id) => id !== 'someone else');
    await syncProjects(shared);
    expect([cloud.rows.size, own.rows.size]).toEqual([1, 1]);
  });

  it('explains a project that cannot be read and syncs the others', async () => {
    cloud.rows.set('broken', { version: 1, data: btoa('nonsense') });
    await laptop.projects.add(film());
    const result = await laptop.once();
    expect(result.problems).toHaveLength(1);
    expect(cloud.rows.size).toBe(2);
    expect(cloud.rows.get('broken')).toMatchObject({ version: 1 });
  });

  it('ends the same on three devices, whatever is done where', async () => {
    let seed = 7;
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    const devices = [laptop, phone, createDevice()];
    for (let step = 0; step < 150; step++) {
      const device = devices[random(3)] ?? laptop;
      const ids = (await device.projects.list()).projects.map(({ id }) => id);
      const id = ids[random(Math.max(1, ids.length))];
      const action = random(6);
      if (action === 0 && ids.length < 5) await device.projects.add(film(`P${step}`));
      else if (action === 1 && id) await device.projects.remove(id);
      else if (action <= 3 && id) await device.rename(id, `N${step}`);
      else await device.sync();
    }
    for (let i = 0; i < 3; i++) for (const device of devices) await device.sync();
    const [first, ...others] = await Promise.all(devices.map((device) => device.names()));
    for (const names of others) expect(names).toEqual(first);
    expect([...cloud.rows.values()].filter(({ data }) => data !== undefined)).toHaveLength(first?.length ?? -1);
  }, 30_000);
});

describe('packing', () => {
  it('gives back the same project, and refuses another one under its ID', async () => {
    const project = film('ভিডিও 🎬');
    const data = await packProject(project);
    expect(data.startsWith('H4sI')).toBe(true);
    expect(await unpackProject(data, project.id)).toEqual(project);
    await expect(unpackProject(data, 'other')).rejects.toThrow('damaged');
  });
});

describe('secrets', () => {
  it('turn names and passwords into the same key on every device', async () => {
    const key = await passwordKey('Rahim ', 'correct horse');
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(await passwordKey('rahim', 'correct horse')).toBe(key);
    expect(await passwordKey('karim', 'correct horse')).not.toBe(key);
    expect([isValidName('Rahim_1'), isValidName('ab'), isValidName('a b c'), cleanName(' Rahim ')]).toEqual([true, false, false, 'rahim']);
  });

  it('accept a recovery code as people type it', async () => {
    const code = createRecoveryCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(await recoveryKey('rahim', code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l'))).toBe(await recoveryKey('Rahim', code));
  });
});

it('plans nothing for what is the same', () => {
  const record = { id: 'a', userId: 'me', version: 3, revision: 5 };
  expect(planSync(5, record, { id: 'a', version: 3, deleted: false })).toBe('nothing');
  expect(planSync(undefined, undefined, { id: 'a', version: 3, deleted: true })).toBe('nothing');
});
