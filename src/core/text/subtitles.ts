import { EditError } from '../project/EditError';

/** Times in microseconds. */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

const TIME = String.raw`(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})`;
const TIMING = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}`);

const toMicros = ([hours, minutes, seconds, fraction]: (string | undefined)[]) =>
  ((Number(hours ?? 0) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1e6 + Number((fraction ?? '').padEnd(3, '0')) * 1000;

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };

/** Reads SubRip (.srt) and WebVTT (.vtt) files. Formatting inside the text is left out. */
export function parseSubtitles(file: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.split('\n');
    const index = lines.findIndex((line) => TIMING.test(line));
    const match = TIMING.exec(lines[index] ?? '');
    if (!match) continue;
    const text = lines
      .slice(index + 1)
      .join('\n')
      .replace(/<[^>]*>|\{\\[^}]*\}/g, '')
      .replace(/&(?:amp|lt|gt|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
      .trim();
    const [start, end] = [toMicros(match.slice(1, 5)), toMicros(match.slice(5, 9))];
    if (text && end > start) cues.push({ start, end, text });
  }
  if (cues.length === 0) throw new EditError('No subtitles were found in this file. Use a .srt or .vtt file.');
  return cues.sort((a, b) => a.start - b.start);
}

function formatTime(time: number): string {
  const milliseconds = Math.round(time / 1000);
  const pad = (value: number, length = 2) => String(Math.floor(value)).padStart(length, '0');
  return `${pad(milliseconds / 3_600_000)}:${pad((milliseconds / 60_000) % 60)}:${pad((milliseconds / 1000) % 60)},${pad(milliseconds % 1000, 3)}`;
}

/** Writes a .srt file. An empty line would end a subtitle early, so those are left out. */
export const formatSubtitles = (cues: readonly Cue[]): string =>
  cues.map(({ start, end, text }, index) => `${index + 1}\n${formatTime(start)} --> ${formatTime(end)}\n${text.replace(/\n\s*\n/g, '\n')}\n`).join('\n');
