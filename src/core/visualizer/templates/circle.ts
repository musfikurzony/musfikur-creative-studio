import { closedCurve, mirrored, percent, type VisualTemplate } from '../template';

export const circle: VisualTemplate = {
  id: 'circle',
  name: 'Circular spectrum',
  uses: ['image'],
  params: [percent('radius', 'Radius', 0.24, 0.05, 0.45), percent('reach', 'Reaction', 0.22, 0.02, 0.5), percent('line', 'Line width', 0.3), percent('fill', 'Fill', 0.18), percent('echo', 'Echoes', 0.5)],
  draw({ context, width, height, sound, param, mix, clock, image }) {
    const unit = Math.min(width, height);
    const radius = unit * param('radius') * (1 + sound.kick * 0.1);
    const [x, y] = [width / 2, height / 2];
    const shape = (fall: number, more: number) => {
      const values = mirrored(sound.bands(48, fall));
      closedCurve(
        context,
        Array.from(values, (value, i) => {
          const angle = ((i + 0.5) / values.length) * 2 * Math.PI + Math.PI / 2 + clock * 0.15;
          const distance = radius + value * unit * param('reach') * more;
          return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance] as const;
        }),
      );
    };
    const paint = context.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
    for (const stop of [0, 0.5, 1]) paint.addColorStop(stop, mix(stop));
    context.fillStyle = paint;
    context.strokeStyle = paint;
    context.lineWidth = unit * (0.001 + param('line') * 0.016);
    // Slower shapes further out, like a wake.
    for (const [index, fall] of [1.4, 0.7].entries()) {
      const opacity = param('echo') * (0.25 + index * 0.25);
      if (opacity <= 0) continue;
      context.globalAlpha = opacity;
      shape(fall, 1.25 - index * 0.1);
      context.stroke();
    }
    shape(0.25, 1);
    context.globalAlpha = param('fill');
    context.fill();
    context.globalAlpha = 1;
    context.stroke();
    const inner = radius * 0.9;
    context.save();
    context.beginPath();
    context.arc(x, y, inner, 0, 2 * Math.PI);
    context.clip();
    image(x - inner, y - inner, inner * 2);
    context.restore();
  },
};
