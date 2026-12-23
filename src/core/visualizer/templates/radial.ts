import { count, mirrored, percent, toggle, type VisualTemplate } from '../template';

export const radial: VisualTemplate = {
  id: 'radial',
  name: 'Radial bars',
  uses: ['image', 'colorBy'],
  params: [count('count', 'Bars', 120, 24, 240), percent('radius', 'Radius', 0.2, 0.05, 0.45), percent('reach', 'Length', 0.24, 0.02, 0.5), percent('thick', 'Thickness', 0.55, 0.05, 1), toggle('inside', 'Also inwards', 0), toggle('turn', 'Turn', 1)],
  draw({ context, width, height, sound, param, color, mix, clock, image }) {
    const unit = Math.min(width, height);
    const values = mirrored(sound.bands(Math.round(param('count') / 2)));
    const radius = unit * param('radius') * (1 + sound.kick * 0.12);
    context.translate(width / 2, height / 2);
    context.save();
    context.rotate(param('turn') * clock * 0.25 + Math.PI / 2);
    context.lineCap = 'round';
    const step = (2 * Math.PI) / values.length;
    const thickness = Math.max(1, radius * step * param('thick'));
    context.lineWidth = thickness;
    values.forEach((value, i) => {
      const length = Math.max(thickness * 0.1, value * unit * param('reach'));
      // The same colors on both halves.
      const place = 1 - Math.abs((i + 0.5) / values.length - 0.5) * 2;
      context.strokeStyle = color(place, value);
      context.save();
      context.rotate((i + 0.5) * step);
      context.beginPath();
      context.moveTo(radius - param('inside') * length * 0.4, 0);
      context.lineTo(radius + length, 0);
      context.stroke();
      context.restore();
    });
    context.restore();
    const inner = radius * 0.86;
    context.save();
    context.beginPath();
    context.arc(0, 0, inner, 0, 2 * Math.PI);
    context.clip();
    if (!image(-inner, -inner, inner * 2)) {
      const paint = context.createRadialGradient(0, 0, 0, 0, 0, inner);
      paint.addColorStop(0, mix(0.5, 0.1 + sound.bass * 0.6));
      paint.addColorStop(1, mix(0.5, 0));
      context.fillStyle = paint;
      context.fillRect(-inner, -inner, inner * 2, inner * 2);
    }
    context.restore();
  },
};
