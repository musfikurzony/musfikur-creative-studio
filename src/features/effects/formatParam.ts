import type { ParamSpec } from '@/core/dsp/types';

export function formatParam({ unit, step }: Pick<ParamSpec, 'unit' | 'step'>, value: number): string {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  switch (unit) {
    case 'dB':
      return `${value > 0 ? '+' : ''}${value.toFixed(digits)} dB`;
    case 'Hz':
      return value >= 1000 ? `${Number((value / 1000).toFixed(2))} kHz` : `${Number(value.toFixed(digits))} Hz`;
    case 'ms':
      return value >= 1000 ? `${Number((value / 1000).toFixed(2))} s` : `${Number(value.toFixed(value < 10 ? 1 : 0))} ms`;
    case '%':
      return `${Math.round(value)}%`;
    case ':1':
      return `${value.toFixed(1)}:1`;
    case 'Q':
      return value.toFixed(1);
  }
}
