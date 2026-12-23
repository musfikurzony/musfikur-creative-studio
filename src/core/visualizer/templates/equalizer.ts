import { count, percent, toggle, type VisualTemplate } from '../template';

export const equalizer: VisualTemplate = {
  id: 'equalizer',
  name: 'Equalizer lights',
  uses: ['colorBy'],
  params: [count('columns', 'Columns', 20, 4, 60), count('steps', 'Lights in a column', 16, 4, 40), percent('height', 'Height', 0.7, 0.1, 1), percent('gap', 'Space between', 0.25, 0, 0.8), percent('off', 'Unlit lights', 0.12, 0, 0.5), toggle('caps', 'Falling caps', 1)],
  draw({ context, width, height, sound, settings, param, mix }) {
    const [columns, steps] = [param('columns'), param('steps')];
    const [values, caps] = [sound.bands(columns), sound.bands(columns, 1.6)];
    const [w, h] = [width * 0.88, height * param('height')];
    const [slotX, slotY] = [w / columns, h / steps];
    const [cellX, cellY] = [slotX * (1 - param('gap')), slotY * (1 - param('gap'))];
    const [left, bottom] = [(width - w) / 2, (height + h) / 2];
    for (let column = 0; column < columns; column++) {
      const lit = Math.round((values[column] as number) * steps);
      const cap = param('caps') === 1 ? Math.round((caps[column] as number) * steps) - 1 : -1;
      for (let step = 0; step < steps; step++) {
        const on = step < lit || step === cap;
        const opacity = on ? 1 : param('off');
        if (opacity <= 0) continue;
        context.fillStyle = mix(settings.colorBy === 'level' ? step / (steps - 1) : column / (columns - 1), opacity);
        context.beginPath();
        context.roundRect(left + slotX * column + (slotX - cellX) / 2, bottom - slotY * (step + 1) + (slotY - cellY) / 2, cellX, cellY, Math.min(cellX, cellY) * 0.2);
        context.fill();
      }
    }
  },
};
