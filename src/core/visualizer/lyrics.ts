import { EditError } from '../project/EditError';
import { parseSubtitles } from '../text/subtitles';
import { MAX_LINE, MAX_LINES, type LyricLine } from './settings';

/** The line being sung, or -1 before the first one. */
export function lineAt(lines: readonly LyricLine[], time: number): number {
  let found = -1;
  for (const [index, line] of lines.entries()) {
    if (line.time > time) break;
    found = index;
  }
  return found;
}

const TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
/** Such as [ar:The Band]. */
const ABOUT = /^\s*\[[a-z#]+:.*\]\s*$/i;

/**
 * Reads lyrics with times (.lrc), subtitles (.srt, .vtt) or plain lines. Lines without a time are spread
 * between the ones around them, up to `length`. Times are in microseconds.
 */
export function parseLyrics(source: string, length: number): LyricLine[] {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/\d\s*-->\s*\d/.test(text)) {
    const cues = parseSubtitles(text);
    return limited(
      cues.flatMap((cue, index) => {
        const next = cues[index + 1];
        // An empty line takes the words away when nobody sings for a while.
        const pause = !next || next.start - cue.end > 1.5e6 ? [{ time: Math.round(cue.end), text: '' }] : [];
        return [{ time: Math.round(cue.start), text: cue.text.replaceAll('\n', ' ') }, ...pause];
      }),
    );
  }
  const found: { time: number | undefined; text: string }[] = [];
  for (const line of text.split('\n')) {
    if (ABOUT.test(line) && !line.match(TAG)) continue;
    const words = line.replace(TAG, '').trim();
    const times = [...line.matchAll(TAG)].map(([, minutes, seconds, fraction]) => (Number(minutes) * 60 + Number(seconds)) * 1e6 + Number((fraction ?? '').padEnd(3, '0')) * 1000);
    if (times.length > 0) found.push(...times.map((time) => ({ time, text: words })));
    else if (words) found.push({ time: undefined, text: words });
  }
  if (!found.some((line) => line.text)) throw new EditError('No lyrics were found. Write one line of the song on each line.');
  const timed = found.filter((line) => line.time !== undefined);
  if (timed.length === found.length) return limited(timed.map(({ time = 0, text }) => ({ time, text })).sort((a, b) => a.time - b.time));
  return limited(
    found.map((line, index) => {
      if (line.time !== undefined) return { time: line.time, text: line.text };
      const before = found.findLastIndex((other, i) => i < index && other.time !== undefined);
      const after = found.findIndex((other, i) => i > index && other.time !== undefined);
      const [from, to] = [before < 0 ? 0 : (found[before]?.time ?? 0), after < 0 ? length : (found[after]?.time ?? length)];
      const [first, last] = [before < 0 ? 0 : before, after < 0 ? found.length : after];
      return { time: Math.round(from + ((index - first) / Math.max(1, last - first)) * Math.max(0, to - from)), text: line.text };
    }),
  );
}

function limited(lines: LyricLine[]): LyricLine[] {
  if (lines.length > MAX_LINES) throw new EditError(`Lyrics can have up to ${MAX_LINES} lines.`);
  return lines.map(({ time, text }) => ({ time, text: text.slice(0, MAX_LINE) })).sort((a, b) => a.time - b.time);
}

/** As an .lrc file. Lines from before the start of the clip are left out. */
export const formatLyrics = (lines: readonly LyricLine[]): string =>
  lines
    .filter((line) => line.time >= 0)
    .map(({ time, text }) => {
      const hundredths = Math.round(time / 10_000);
      const pad = (value: number) => String(Math.floor(value)).padStart(2, '0');
      return `[${pad(hundredths / 6000)}:${pad((hundredths / 100) % 60)}.${pad(hundredths % 100)}] ${text}`.trimEnd();
    })
    .join('\n');
