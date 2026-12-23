import { count, percent, toggle, type VisualTemplate } from '../template';

export const rows: VisualTemplate = {
  id: 'rows',
  name: 'Horizontal spectrum',
  uses: ['colorBy'],
  params: [count('count', 'Rows', 28, 4, 80), percent('length', 'Length', 0.42, 0.05, 1), percent('gap', 'Space between', 0.4, 0, 0.9), percent('round', 'Round corners', 1), toggle('both', 'From both sides', 1), toggle('middle', 'From the middle', 0)],
  draw({ context, width, height, sound, param, color }) {
    const total = param('count');
    const values = sound.bands(total);
    const slot = height / total;
    const bar = Math.max(1, slot * (1 - param('gap')));
    values.forEach((value, i) => {
      const size = Math.max(bar / 2, value * width * param('length'));
      const y = height - slot * (i + 1) + (slot - bar) / 2;
      context.fillStyle = color(i / Math.max(1, total - 1), value);
      context.beginPath();
      const corner = (param('round') * bar) / 2;
      if (param('middle') === 1) context.roundRect((width - size) / 2, y, size, bar, corner);
      else {
        // The round end on the edge of the picture lies outside of it.
        context.roundRect(-corner, y, size + corner, bar, corner);
        if (param('both') === 1) context.roundRect(width - size, y, size + corner, bar, corner);
      }
      context.fill();
    });
  },
};
