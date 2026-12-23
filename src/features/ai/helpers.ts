import { AudioLines, Captions, Clapperboard, Drum, MicVocal, ScanFace, Scissors, Sparkles, SunMedium, UserRound, type LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import type { Project } from '@/core/project/schema';
import type { ModelId } from '@/services/ai/modelFiles';
import { BeatsHelper } from './BeatsHelper';
import { CleanVoiceHelper } from './CleanVoiceHelper';
import { ColorsHelper } from './ColorsHelper';
import { CutoutHelper } from './CutoutHelper';
import { PausesHelper } from './PausesHelper';
import { ReframeHelper } from './ReframeHelper';
import { ScenesHelper } from './ScenesHelper';
import { SubtitlesHelper } from './SubtitlesHelper';
import { VocalsHelper } from './VocalsHelper';

export interface HelperProps {
  project: Project;
  /** For `useAiStore`. */
  id: string;
}

export interface Helper {
  id: string;
  name: string;
  hint: string;
  group: 'Speech' | 'Sound' | 'Picture';
  icon: LucideIcon;
  /** What it downloads the first time. */
  model?: ModelId;
  Form: ComponentType<HelperProps>;
}

/** Every helper, in the order of the page. To add one, write its form and list it here. */
export const HELPERS: readonly Helper[] = [
  { id: 'subtitles', name: 'Automatic subtitles', hint: 'Writes down what is said, at the right time', group: 'Speech', icon: Captions, model: 'whisper-base', Form: SubtitlesHelper },
  { id: 'pauses', name: 'Remove pauses', hint: 'Cuts out the silence between sentences', group: 'Speech', icon: Scissors, Form: PausesHelper },
  { id: 'clean-voice', name: 'Clean up a voice', hint: 'Removes hum and steady background noise', group: 'Speech', icon: Sparkles, Form: CleanVoiceHelper },
  { id: 'vocals', name: 'Vocals', hint: 'Turns the singing in a song down, or keeps only that', group: 'Sound', icon: MicVocal, Form: VocalsHelper },
  { id: 'beats', name: 'Cut to the beat', hint: 'Changes pictures in time with the music', group: 'Sound', icon: Drum, Form: BeatsHelper },
  { id: 'cutout', name: 'Remove the background', hint: 'Cuts out the people in a video or a photo', group: 'Picture', icon: UserRound, model: 'modnet', Form: CutoutHelper },
  { id: 'reframe', name: 'Automatic reframing', hint: 'Fills another format and keeps people in view', group: 'Picture', icon: ScanFace, model: 'modnet', Form: ReframeHelper },
  { id: 'scenes', name: 'Split into scenes', hint: 'Finds the cuts in a finished video', group: 'Picture', icon: Clapperboard, Form: ScenesHelper },
  { id: 'colors', name: 'Improve light and color', hint: 'Sets the color sliders for you', group: 'Picture', icon: SunMedium, Form: ColorsHelper },
];

export const HELPER_GROUPS = [
  ['Speech', Captions],
  ['Sound', AudioLines],
  ['Picture', Clapperboard],
] as const;
