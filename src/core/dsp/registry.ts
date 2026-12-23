import { amplify, compressor, gate, limiter } from './effects/dynamics';
import { graphicEq, highPass, lowPass, parametricEq } from './effects/filters';
import { noiseReduction } from './effects/noiseReduction';
import { chorus, delay, echo, flanger, reverb, stereoWidth } from './effects/space';
import { isolateVoice, reduceVocals } from './effects/voice';
import type { EffectDefinition, Params } from './types';

/** Every effect, in the order of the menu. To add one, write its module and list it here. */
export const EFFECTS: readonly EffectDefinition[] = [
  graphicEq,
  parametricEq,
  highPass,
  lowPass,
  amplify,
  compressor,
  limiter,
  noiseReduction,
  gate,
  reduceVocals,
  isolateVoice,
  reverb,
  echo,
  delay,
  chorus,
  flanger,
  stereoWidth,
];

const byType = new Map(EFFECTS.map((effect) => [effect.type, effect]));

/** Undefined for effects from a newer version of the app. They are kept, but not heard. */
export const findEffect = (type: string): EffectDefinition | undefined => byType.get(type);

/** Every number the effect needs: stored values within their limits, and starting values for the rest. */
export const resolveParams = (definition: EffectDefinition, params: Params): Record<string, number> =>
  Object.fromEntries(
    definition.params.map(({ key, min, max, initial }) => {
      const value = params[key];
      return [key, typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : initial];
    }),
  );
