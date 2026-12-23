/** Languages the speech model knows, the ones most asked for. It was made with far more English than anything else. */
export const LANGUAGES = [
  ['auto', 'Find out'],
  ['en', 'English'],
  ['ar', 'Arabic'],
  ['bn', 'Bengali'],
  ['zh', 'Chinese'],
  ['nl', 'Dutch'],
  ['fr', 'French'],
  ['de', 'German'],
  ['hi', 'Hindi'],
  ['id', 'Indonesian'],
  ['it', 'Italian'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['pl', 'Polish'],
  ['pt', 'Portuguese'],
  ['ru', 'Russian'],
  ['es', 'Spanish'],
  ['tr', 'Turkish'],
  ['ur', 'Urdu'],
  ['vi', 'Vietnamese'],
] as const satisfies readonly (readonly [string, string])[];

/** The name of any language, also one that is not in the list. */
export const languageName = (code: string): string => new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;

/** Where mistakes are common with a model of this size. */
export const isWellKnown = (code: string): boolean => ['auto', 'en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'pl', 'ru'].includes(code);
