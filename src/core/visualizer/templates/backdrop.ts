import { count, percent, scatter, type VisualTemplate } from '../template';

export const backdrop: VisualTemplate = {
  id: 'backdrop',
  name: 'Moving background',
  params: [count('blobs', 'Lights', 6, 2, 14), percent('size', 'Size', 0.6, 0.15, 1), percent('light', 'Brightness', 0.7), percent('react', 'Reaction', 0.6)],
  draw({ context, width, height, sound, param, mix, clock }) {
    context.fillStyle = '#08080a';
    context.fillRect(0, 0, width, height);
    const total = param('blobs');
    const energy = [sound.bass, sound.mid, sound.treble];
    context.globalCompositeOperation = 'lighter';
    for (let i = 0; i < total; i++) {
      const value = energy[i % 3] as number;
      const drift = (axis: number) => Math.sin(clock * (0.12 + scatter(i, axis, 1) * 0.22) + scatter(i, axis, 2) * 2 * Math.PI);
      const [x, y] = [width * (0.5 + 0.48 * drift(0)), height * (0.5 + 0.48 * drift(1))];
      const radius = Math.max(width, height) * param('size') * (0.35 + scatter(i, 7) * 0.3) * (1 - param('react') * 0.45 + value * param('react') * 0.9 + (i % 3 === 0 ? sound.kick * param('react') * 0.25 : 0));
      const opacity = param('light') * (0.55 * (1 - param('react')) + param('react') * (0.12 + value * 0.75));
      const paint = context.createRadialGradient(x, y, 0, x, y, Math.max(1, radius));
      const place = total > 1 ? i / (total - 1) : 0;
      paint.addColorStop(0, mix(place, opacity));
      paint.addColorStop(0.5, mix(place, opacity * 0.35));
      paint.addColorStop(1, mix(place, 0));
      context.fillStyle = paint;
      context.fillRect(0, 0, width, height);
    }
    context.globalCompositeOperation = 'source-over';
  },
};
