import { groupWords, type CaptionStyle, type Word } from '@/core/ai/captions';
import type { Cue } from '@/core/text/subtitles';
import { openFrom } from '../audio/analyzeMix';
import { renderMix, type MixSource } from '../audio/MixRenderer';
import type { Report } from '../audio/workerJob';
import { openSpeech, SPEECH_RATE } from './speech';

export interface SpeechJob {
  source: MixSource;
  files: Map<string, Blob>;
  range: { start: number; end: number };
  /** A code such as "en", or "auto". */
  language: string;
  /** Into English, the only language the model can translate to. */
  translate: boolean;
  style: CaptionStyle;
}

export interface SpeechResult {
  cues: Cue[];
  language: string;
}

/** The model hears 30 seconds at a time. A piece ends at the quietest moment of its last part, so no word is cut in two. */
const LONGEST = 28 * SPEECH_RATE;
const SEARCH = 10 * SPEECH_RATE;
const STEP = SPEECH_RATE / 10;
/** Quieter pieces have no speech. The model would make something up. */
const SILENT = 0.003;

const level = (sound: Float32Array, from: number) => {
  let sum = 0;
  for (let i = from; i < from + STEP; i++) sum += (sound[i] as number) ** 2;
  return Math.sqrt(sum / STEP);
};

function quietest(sound: Float32Array): number {
  let [best, lowest] = [sound.length, Infinity];
  for (let at = sound.length - SEARCH; at + STEP <= sound.length; at += STEP / 2) {
    const loudness = level(sound, at);
    if (loudness <= lowest) [best, lowest] = [at + STEP / 2, loudness];
  }
  return best;
}

const isSilent = (sound: Float32Array) => {
  for (let at = 0; at + STEP <= sound.length; at += STEP) if (level(sound, at) > SILENT) return false;
  return true;
};

/** Writes down what is said. The sound is read piece by piece, so its length makes no difference for memory. */
export async function transcribe({ source, files, range, language, translate, style }: SpeechJob, report: Report): Promise<SpeechResult> {
  const loading = 'Getting the speech model';
  report(0, loading);
  const listener = await openSpeech((fraction) => report(fraction, loading));
  const listening = 'Listening';
  report(0, listening);
  const total = ((range.end - range.start) / 1e6) * SPEECH_RATE;
  const words: Word[] = [];
  const waiting = new Float32Array(LONGEST);
  let [filled, done] = [0, 0];
  let spoken = language === 'auto' ? undefined : language;

  async function hear(length: number) {
    const piece = waiting.slice(0, length);
    if (!isSilent(piece)) {
      spoken ??= await listener.detect(piece);
      const [offset, seconds] = [done / SPEECH_RATE, length / SPEECH_RATE];
      for (const { text, start, end } of await listener.hear(piece, spoken, translate)) {
        if (start < seconds) words.push({ text, start: offset + start, end: offset + Math.min(end, seconds) });
      }
    }
    waiting.copyWithin(0, length, filled);
    filled -= length;
    done += length;
    report(Math.min(1, done / total), listening);
  }

  for await (const [left, right] of renderMix(source, range, SPEECH_RATE, openFrom(files))) {
    for (let i = 0; i < left.length; i++) {
      waiting[filled++] = ((left[i] as number) + (right[i] as number)) / 2;
      if (filled === LONGEST) await hear(quietest(waiting));
    }
  }
  if (filled > STEP) await hear(filled);
  const cues = groupWords(words, style).map((cue) => ({ ...cue, start: cue.start + range.start, end: cue.end + range.start }));
  return { cues, language: spoken ?? language };
}
