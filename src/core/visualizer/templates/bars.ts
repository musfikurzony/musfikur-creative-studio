import { count, percent, toggle, type VisualTemplate } from '../template';

export const bars: VisualTemplate = {
  id: 'bars',
  name: 'Frequency bars',
  uses: ['colorBy'],
  params: [
    count('count', 'Bars', 64, 8, 160),
    percent('height', 'Height', 0.55, 0.05, 1),
    percent('gap', 'Space between', 0.35, 0, 0.9),
    percent('round', 'Round corners', 0.6),
    percent('base', 'Up and down', 0.88),
    toggle('mirror', 'Grow up and down', 0),
    toggle('center', 'Low sounds in the middle', 0),
    toggle('caps', 'Falling caps', 1),
  ],
  draw({ context, width, height, sound, param, color }) {
    const centered = param('center') === 1;
    const total = param('count');
    const shown = centered ? Math.ceil(total / 2) : total;
    const [values, caps] = [sound.bands(shown), sound.bands(shown, 1.6)];
    const margin = width * 0.06;
    const slot = (width - 2 * margin) / total;
    const bar = Math.max(1, slot * (1 - param('gap')));
    const base = height * param('base');
    const most = height * param('height');
    const both = param('mirror') === 1;
    const least = Math.min(bar, height * 0.006);
    for (let i = 0; i < total; i++) {
      const band = centered ? Math.min(shown - 1, Math.floor(Math.abs(i - (total - 1) / 2))) : i;
      const value = values[band] as number;
      const x = margin + slot * i + (slot - bar) / 2;
      const size = Math.max(least, value * most);
      context.fillStyle = color(total > 1 ? i / (total - 1) : 0, value);
      context.beginPath();
      context.roundRect(x, both ? base - size / 2 : base - size, bar, size, (param('round') * Math.min(bar, size)) / 2);
      context.fill();
      if (param('caps') === 1 && !both) {
        const top = base - Math.max(size, (caps[band] as number) * most) - least * 2.5;
        context.fillRect(x, top, bar, least);
      }
    }
  },
};
