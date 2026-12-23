import type { VisualTemplate } from './template';
import { backdrop } from './templates/backdrop';
import { bars } from './templates/bars';
import { circle } from './templates/circle';
import { cover } from './templates/cover';
import { equalizer } from './templates/equalizer';
import { lyrics } from './templates/lyrics';
import { particles } from './templates/particles';
import { radial } from './templates/radial';
import { rows } from './templates/rows';
import { scope } from './templates/scope';
import { shapes } from './templates/shapes';
import { waveform } from './templates/waveform';
import { words } from './templates/words';
import type { VisualSettings } from './settings';

/** Every design there is. A new one only has to be added here. */
export const TEMPLATES: readonly VisualTemplate[] = [bars, circle, radial, rows, waveform, scope, particles, shapes, equalizer, backdrop, cover, words, lyrics];

const byId = new Map(TEMPLATES.map((template) => [template.id, template]));
export const templateOf = (id: string): VisualTemplate | undefined => byId.get(id);

/** A setting of the template itself, within its limits. */
export function paramOf({ template, params }: Pick<VisualSettings, 'template' | 'params'>, key: string): number {
  const spec = templateOf(template)?.params.find((param) => param.key === key);
  if (!spec) return 0;
  return Math.max(spec.min, Math.min(spec.max, params[key] ?? spec.initial));
}
