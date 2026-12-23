import type { Cue } from '../text/subtitles';

export interface Word {
  /** In seconds. */
  start: number;
  end: number;
  text: string;
}

export interface CaptionStyle {
  /** Letters in one line. */
  line: number;
  lines: number;
}

export const CAPTION_STYLES = {
  full: { line: 42, lines: 2 },
  short: { line: 22, lines: 1 },
} as const satisfies Record<string, CaptionStyle>;

const MAX_SECONDS = 6;
/** A pause this long starts a new subtitle. */
const PAUSE = 0.7;
/** Enough time to read something short. */
const MIN_SECONDS = 0.8;
/** No spoken word takes longer. What is left is a pause that was counted with it. */
const MAX_WORD = 1.2;
const SENTENCE_END = /[.!?…।。？！]["'”’)]*$/;
const PART_END = /[,;:،、，]$/;

/** Breaks a text into lines of about the same length. */
function wrap(text: string, { line, lines }: CaptionStyle): string {
  if (text.length <= line || lines < 2) return text;
  const middle = text.length / 2;
  let best = -1;
  for (let at = text.indexOf(' '); at >= 0; at = text.indexOf(' ', at + 1)) if (best < 0 || Math.abs(at - middle) < Math.abs(best - middle)) best = at;
  return best < 0 ? text : `${text.slice(0, best)}\n${text.slice(best + 1)}`;
}

/** Turns single words into subtitles that are easy to read. Times are in seconds, those of the subtitles in microseconds. */
export function groupWords(words: readonly Word[], style: CaptionStyle): Cue[] {
  const longest = style.line * style.lines;
  const groups: Word[][] = [];
  let group: Word[] = [];
  const textOf = (part: readonly Word[]) => part.map(({ text }) => text).join('').replace(/\s+/g, ' ').trim();
  const flush = () => {
    if (textOf(group)) groups.push(group);
    group = [];
  };
  for (const { text, start, end } of words) {
    const word = { text, start, end: Math.max(start, Math.min(end, start + MAX_WORD)) };
    const [first, last] = [group[0], group.at(-1)];
    const tooLong = first && (textOf([...group, word]).length > longest || word.end - first.start > MAX_SECONDS);
    if (tooLong && /^\s/.test(text)) {
      // Rather break after a comma than leave a word or two alone.
      const comma = group.findLastIndex((w) => PART_END.test(w.text));
      const rest = comma >= group.length / 2 ? group.splice(comma + 1) : [];
      flush();
      group = rest;
    } else if (last && start - last.end > PAUSE) flush();
    group.push(word);
    if (SENTENCE_END.test(text) && textOf(group).length > style.line / 4) flush();
  }
  flush();
  return groups.map((part, index) => {
    const start = (part[0] as Word).start;
    const end = Math.max((part.at(-1) as Word).end, start + MIN_SECONDS);
    const next = groups[index + 1]?.[0]?.start ?? Infinity;
    // A tiny gap would only flicker.
    const until = next - end < 0.2 ? next : end;
    return { start: Math.round(start * 1e6), end: Math.round(Math.min(until, next) * 1e6), text: wrap(textOf(part), style) };
  });
}
