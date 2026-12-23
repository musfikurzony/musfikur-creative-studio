import type { VisualSettings } from './settings';

export interface VisualPreset {
  id: string;
  name: string;
  /** Goes behind the other pictures instead of in front of them. */
  behind?: boolean;
  settings: Partial<VisualSettings> & Pick<VisualSettings, 'template'>;
}

/** Ready-made designs. They only use settings the user can change too. */
export const VISUAL_PRESETS: readonly VisualPreset[] = [
  { id: 'neon', name: 'Neon bars', settings: { template: 'bars', glow: 0.5 } },
  { id: 'skyline', name: 'Skyline', settings: { template: 'bars', colors: ['#fde68a', '#fb923c', '#ef4444'], colorBy: 'level', glow: 0.15, params: { count: 40, center: 1, round: 0, caps: 0, gap: 0.15, base: 1, height: 0.7 } } },
  { id: 'mirror', name: 'Mirror bars', settings: { template: 'bars', colors: ['#22d3ee', '#a5f3fc', '#22d3ee'], params: { count: 90, mirror: 1, center: 1, base: 0.5, height: 0.7, round: 1 } } },
  { id: 'halo', name: 'Halo', settings: { template: 'circle', colors: ['#34d399', '#22d3ee', '#818cf8'], glow: 0.5 } },
  { id: 'sunburst', name: 'Sunburst', settings: { template: 'radial', colors: ['#f43f5e', '#fb923c', '#fde047'], glow: 0.35 } },
  { id: 'edges', name: 'Side bars', settings: { template: 'rows', colors: ['#a3e635', '#2dd4bf', '#3b82f6'] } },
  { id: 'wave', name: 'Waveform', settings: { template: 'waveform', colors: ['#38bdf8', '#e0f2fe', '#38bdf8'], glow: 0.2 } },
  { id: 'scope', name: 'Oscilloscope', settings: { template: 'scope', colors: ['#4ade80', '#bbf7d0', '#4ade80'], glow: 0.6 } },
  { id: 'sparks', name: 'Sparks', settings: { template: 'particles', colors: ['#fef08a', '#fb923c', '#f43f5e'], glow: 0.4 } },
  { id: 'fireflies', name: 'Fireflies', settings: { template: 'particles', colors: ['#d9f99d', '#86efac', '#fde68a'], glow: 0.5, params: { rise: 1, size: 0.5, amount: 0.35, spread: 0.8 } } },
  { id: 'crystal', name: 'Crystal', settings: { template: 'shapes', colors: ['#e879f9', '#818cf8', '#22d3ee'], glow: 0.4 } },
  { id: 'studio', name: 'Studio lights', settings: { template: 'equalizer', colors: ['#22c55e', '#facc15', '#ef4444'], colorBy: 'level', glow: 0.2 } },
  { id: 'aurora', name: 'Aurora', behind: true, settings: { template: 'backdrop', colors: ['#0ea5e9', '#8b5cf6', '#10b981'], glow: 0, smoothing: 0.75 } },
  { id: 'record', name: 'Record', settings: { template: 'cover', colors: ['#fb7185', '#f0abfc', '#93c5fd'], glow: 0.25 } },
  { id: 'cover', name: 'Album cover', settings: { template: 'cover', colors: ['#e5e7eb', '#ffffff', '#e5e7eb'], glow: 0.15, params: { disc: 0 } } },
  { id: 'dance', name: 'Dancing text', settings: { template: 'words', colors: ['#fde047', '#fb7185', '#a78bfa'], glow: 0.3 } },
  { id: 'lyrics', name: 'Lyrics', settings: { template: 'lyrics', colors: ['#fde047', '#fb923c', '#f472b6'], glow: 0.2 } },
];
