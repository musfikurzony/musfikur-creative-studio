import { AudioLines, AudioWaveform, Clapperboard, FolderOpen, Sparkles, Upload, type LucideIcon } from 'lucide-react';

export type WorkspaceId = 'audio' | 'video' | 'visualizer' | 'ai' | 'media' | 'export';

export interface PlannedGroup {
  title: string;
  /** Milestone number in ROADMAP.md. */
  phase: number;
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
    started: true,
    layout: 'editor',
    planned: [
      {
        title: 'Audio editing',
        phase: 4,
        items: ['Cut, copy and paste', 'Trim, split and join', 'Fades and crossfades', 'Reverse', 'Silence', 'Undo and redo'],
      },
      { title: 'Multitrack', phase: 5, items: ['Multiple tracks', 'Mute, solo and lock', 'Volume and pan', 'Snapping'] },
      {
        title: 'Effects, recording and analysis',
        phase: 6,
        items: [
          'Microphone recording',
          'Equalizers and filters',
          'Compressor and limiter',
          'Noise reduction and gate',
          'Reverb, echo and delay',
          'Chorus and flanger',
          'Pitch, tempo and speed',
          'Spectrogram',
          'Loudness and peak levels',
          'BPM detection',
        ],
      },
    ],
  },
  {
    id: 'video',
    name: 'Video Studio',
    shortName: 'Video',
    icon: Clapperboard,
    accent: 'var(--color-video)',
    summary: 'Cut footage, add titles and transitions, and grade color.',
    layout: 'editor',
    planned: [
      { title: 'Preview and timeline', phase: 8, items: ['Video preview', 'Clip thumbnails', 'Multiple video tracks'] },
      {
        title: 'Video editing',
        phase: 9,
        items: ['Split and trim', 'Crop, resize and rotate', 'Speed changes', 'Freeze frame', 'Reverse where supported'],
      },
      {
        title: 'Text, transitions and effects',
        phase: 10,
        items: [
          'Titles and lower thirds',
          'Subtitles',
          'Fade, dissolve, wipe, slide and zoom',
          'Color correction and LUTs',
          'Blur and sharpen',
          'Chroma key',
          'Keyframe animation',
        ],
      },
      { title: 'Sound with picture', phase: 11, items: ['Background music', 'Voiceover', 'Volume automation', 'Audio ducking'] },
    ],
  },
  {
    id: 'visualizer',
    name: 'Music Visualizer Studio',
    shortName: 'Visualizer',
    icon: AudioWaveform,
    accent: 'var(--color-visual)',
    summary: 'Turn a song into animation that moves with the music.',
    layout: 'editor',
    planned: [
      {
        title: 'Visualizer styles',
        phase: 12,
        items: [
          'Frequency bars',
          'Circular and radial spectrum',
          'Waveform and oscilloscope',
          'Particles',
          'Geometric shapes',
          'Album cover',
          'Animated text and lyrics',
        ],
      },
      {
        title: 'Controls',
        phase: 12,
        items: ['Bass, mid and treble sensitivity', 'Colors and gradients', 'Background image or video', 'Logo and text', 'Template presets'],
      },
    ],
  },
  {
    id: 'ai',
    name: 'AI Studio',
    shortName: 'AI',
    icon: Sparkles,
    accent: NEUTRAL,
    summary: 'Optional helpers for slow jobs. Editing will never depend on them.',
    layout: 'page',
    planned: [
      { title: 'Speech', phase: 14, items: ['Speech to text', 'Automatic subtitles', 'Text to speech'] },
      { title: 'Sound', phase: 14, items: ['Voice isolation', 'Background noise removal', 'Vocal reduction', 'Silence removal', 'Beat sync'] },
      { title: 'Picture', phase: 14, items: ['Scene detection', 'Background removal', 'Automatic reframing', 'Video enhancement'] },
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
    planned: [
      { title: 'Audio export', phase: 7, items: ['WAV, MP3 and FLAC', 'Full mix', 'Single track', 'Selected region'] },
      { title: 'Video export', phase: 13, items: ['MP4 and WebM', '1080p, and 4K where supported', 'Progress and cancel', 'Render queue'] },
    ],
  },
];

export const findWorkspace = (id: string | undefined): Workspace | undefined => WORKSPACES.find((w) => w.id === id);

export const workspacePath = (workspace: WorkspaceId, projectId?: string): string =>
  projectId ? `/projects/${projectId}/${workspace}` : `/workspaces/${workspace}`;

/** Whether there is something to use yet, and when the rest is planned. */
export const availability = ({ planned, started }: Workspace): string => {
  if (planned.length === 0) return 'Ready to use';
  const phases = [...new Set(planned.map((group) => group.phase))];
  if (phases.length === 1) return `Planned for Phase ${phases[0]}`;
  const prefix = started ? 'Playback works. More in' : 'Planned for';
  const [first, last] = [Math.min(...phases), Math.max(...phases)];
  return `${prefix} Phases ${first}${last - first === phases.length - 1 && phases.length > 2 ? '–' : ' and '}${last}`;
};
