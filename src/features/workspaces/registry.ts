import { AudioLines, AudioWaveform, Clapperboard, FolderOpen, Sparkles, Upload, type LucideIcon } from 'lucide-react';

export type WorkspaceId = 'audio' | 'video' | 'visualizer' | 'ai' | 'media' | 'export';

export interface PlannedGroup {
  title: string;
  items: string[];
}

export interface Workspace {
  id: WorkspaceId;
  name: string;
  shortName: string;
  icon: LucideIcon;
  /** CSS color used for the workspace's icon. */
  accent: string;
  summary: string;
  /** "editor" has the panel layout with preview and timeline. "page" is a single scrolling page. */
  layout: 'editor' | 'page';
  /** What is still to come. Empty once the workspace is finished. */
  planned: PlannedGroup[];
  /** Some of the workspace can be used already. */
  started?: boolean;
}

const NEUTRAL = 'var(--color-ink)';

export const WORKSPACES: readonly Workspace[] = [
  {
    id: 'audio',
    name: 'Audio Studio',
    shortName: 'Audio',
    icon: AudioLines,
    accent: 'var(--color-audio)',
    summary: 'Record, edit and mix sound across multiple tracks.',
    layout: 'editor',
    planned: [],
  },
  {
    id: 'video',
    name: 'Video Studio',
    shortName: 'Video',
    icon: Clapperboard,
    accent: 'var(--color-video)',
    summary: 'Cut footage, add titles and transitions, and grade color.',
    layout: 'editor',
    planned: [],
  },
  {
    id: 'visualizer',
    name: 'Music Visualizer Studio',
    shortName: 'Visualizer',
    icon: AudioWaveform,
    accent: 'var(--color-visual)',
    summary: 'Turn a song into animation that moves with the music.',
    layout: 'editor',
    planned: [],
  },
  {
    id: 'ai',
    name: 'AI Studio',
    shortName: 'AI',
    icon: Sparkles,
    accent: NEUTRAL,
    summary: 'Optional helpers for slow jobs. They run on this device, without an account or costs.',
    started: true,
    layout: 'page',
    planned: [
      { title: 'Speech', items: ['Text to speech'] },
      { title: 'Picture', items: ['Sharper video from small files'] },
    ],
  },
  {
    id: 'media',
    name: 'Media Library',
    shortName: 'Media',
    icon: FolderOpen,
    accent: NEUTRAL,
    summary: 'Your audio, video and images, stored on this device.',
    layout: 'page',
    planned: [],
  },
  {
    id: 'export',
    name: 'Export Center',
    shortName: 'Export',
    icon: Upload,
    accent: NEUTRAL,
    summary: 'Turn a finished project into a file you can share.',
    layout: 'page',
    planned: [],
  },
];

export const findWorkspace = (id: string | undefined): Workspace | undefined => WORKSPACES.find((w) => w.id === id);

export const workspacePath = (workspace: WorkspaceId, projectId?: string): string =>
  projectId ? `/projects/${projectId}/${workspace}` : `/workspaces/${workspace}`;

/** Whether there is something to use yet. */
export const availability = ({ planned, started }: Workspace): string => (planned.length === 0 || started ? 'Ready to use' : 'Planned');
