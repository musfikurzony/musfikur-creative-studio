import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { cloudAccount, cloudProjects, CloudError, OfflineError, type CloudUser } from '@/services/cloud/client';
import { syncProjects } from '@/services/cloud/syncProjects';
import { projectRepository, syncRepository } from '@/services/storage';
import { errorMessage } from './errorMessage';
import { useExportStore } from './exportStore';
import { notify } from './notificationStore';
import { usePlaybackStore } from './playbackStore';
import { useProjectStore } from './projectStore';
import { useRecordingStore } from './recordingStore';

interface CloudState {
  /** Undefined for everyone who does not use cloud sync. The app then never contacts the cloud. */
  user: CloudUser | undefined;
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  message: string | undefined;
  lastSynced: number | undefined;
  problems: { name: string; message: string }[];
  /** Projects here that belong to another account. */
  foreign: number;

  signUp(name: string, password: string, code: string): Promise<string>;
  signIn(name: string, password: string): Promise<void>;
  /** Sets a new password and returns the new recovery code. */
  recover(name: string, code: string, password: string): Promise<string>;
  signOut(): Promise<void>;
  deleteAccount(password: string): Promise<void>;
  /** Takes projects of other accounts on this device into this one. */
  adoptForeign(): Promise<void>;
  sync(): Promise<void>;
}

const FRESH = { status: 'idle' as const, message: undefined, lastSynced: undefined, problems: [], foreign: 0 };
/** A round can find more to do, such as the copy it made. More than this would be a mistake. */
const MAX_ROUNDS = 4;

/** The project on screen, and whether it may change right now. */
function openProject() {
  const { current } = useProjectStore.getState();
  if (current.status === 'none') return undefined;
  const isBusy =
    usePlaybackStore.getState().status !== 'stopped' ||
    useRecordingStore.getState().status !== 'idle' ||
    useExportStore.getState().items.some(({ status }) => status === 'waiting' || status === 'working');
  return { id: current.id, canChange: !isBusy };
}

/** Two tabs would only get in each other's way. */
const oneTabAtATime = <T>(action: () => Promise<T>): Promise<T> =>
  'locks' in navigator ? (navigator.locks.request('mcs-cloud-sync', action) as Promise<T>) : action();

export const useCloudStore = create<CloudState>()(
  persist(
    (set, get) => {
      let running: Promise<void> | undefined;
      let wanted = false;

      async function round(user: CloudUser): Promise<boolean> {
        const result = await oneTabAtATime(() =>
          syncProjects({ userId: user.id, cloud: cloudProjects, storage: syncRepository, projects: projectRepository, open: openProject() }),
        );
        if (get().user?.id !== user.id) return false;
        if (result.changed.length > 0) {
          const projects = useProjectStore.getState();
          await projects.loadLibrary();
          for (const id of result.changed) await projects.refreshProject(id);
        }
        for (const name of result.copies) {
          notify({ tone: 'info', title: 'A project was changed on two devices', detail: `Both are kept. The other one is called “${name}”.` });
        }
        set({ problems: result.problems, foreign: result.foreign });
        return result.again;
      }

      async function run() {
        const { user } = get();
        if (!user) return;
        set({ status: 'syncing' });
        try {
          let rounds = 0;
          while (((await round(user)) || wanted) && get().user?.id === user.id && ++rounds < MAX_ROUNDS) wanted = false;
          if (get().user?.id !== user.id) return;
          set(({ problems }) =>
            problems.length > 0
              ? { status: 'error', message: `${problems[0]?.name}: ${problems[0]?.message}` }
              : { status: 'synced', message: undefined, lastSynced: Date.now() },
          );
        } catch (error) {
          if (get().user?.id !== user.id) return;
          if (error instanceof CloudError && error.code === 'signed-out') set({ ...FRESH, user: undefined, message: error.message });
          else set({ status: error instanceof OfflineError ? 'offline' : 'error', message: errorMessage(error) });
        }
      }

      const enter = (user: CloudUser) => {
        set({ ...FRESH, user });
        void get().sync();
      };

      return {
        user: undefined,
        ...FRESH,

        async signUp(name, password, code) {
          const { user, recoveryCode } = await cloudAccount.signUp(name, password, code);
          enter(user);
          return recoveryCode;
        },
        async signIn(name, password) {
          enter(await cloudAccount.signIn(name, password));
        },
        async recover(name, code, password) {
          const { user, recoveryCode } = await cloudAccount.recover(name, code, password);
          enter(user);
          return recoveryCode;
        },
        async signOut() {
          await cloudAccount.signOut();
          set({ ...FRESH, user: undefined });
        },
        async deleteAccount(password) {
          const { user } = get();
          if (!user) return;
          await cloudAccount.deleteAccount(user.name, password);
          set({ ...FRESH, user: undefined });
          await syncRepository.forgetAccounts((id) => id === user.id);
        },
        async adoptForeign() {
          const { user } = get();
          if (!user) return;
          await syncRepository.forgetAccounts((id) => id !== user.id);
          await get().sync();
        },

        async sync() {
          if (running) {
            wanted = true;
            return running;
          }
          wanted = false;
          running = run().finally(() => (running = undefined));
          return running;
        },
      };
    },
    { name: 'mcs-cloud', version: 1, partialize: ({ user, lastSynced }) => ({ user, lastSynced }) },
  ),
);
