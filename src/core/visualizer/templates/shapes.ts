import { count, percent, toggle, type VisualTemplate } from '../template';

export const shapes: VisualTemplate = {
  id: 'shapes',
  name: 'Geometric shapes',
  uses: ['colorBy'],
  params: [count('sides', 'Corners', 6, 3, 12), count('rings', 'Shapes', 9, 1, 24), percent('size', 'Size', 0.42, 0.05, 1), percent('line', 'Line width', 0.3), percent('twist', 'Twist', 0.4), toggle('fill', 'Fill', 0)],
  draw({ context, width, height, sound, param, color, clock }) {
    const unit = Math.min(width, height);
    const [rings, sides] = [param('rings'), param('sides')];
    const values = sound.bands(rings);
    context.translate(width / 2, height / 2);
    context.lineJoin = 'round';
    for (let ring = rings - 1; ring >= 0; ring--) {
      const value = values[ring] as number;
      const place = (ring + 1) / rings;
      const radius = unit * param('size') * place * (0.75 + value * 0.45 + sound.kick * 0.12);
      const turn = clock * 0.3 * (ring % 2 ? -1 : 1) + ring * param('twist') * 0.35 + value * param('twist') * 0.6;
      context.beginPath();
      for (let i = 0; i < sides; i++) {
        const angle = turn + (i / sides) * 2 * Math.PI - Math.PI / 2;
        context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
      context.closePath();
      context.strokeStyle = context.fillStyle = color(1 - place, value);
      context.globalAlpha = param('fill') * (0.08 + value * 0.3);
      context.fill();
      context.globalAlpha = 0.25 + value * 0.75;
      context.lineWidth = unit * (0.001 + param('line') * 0.012) * (0.5 + value);
      context.stroke();
    }
    context.globalAlpha = 1;
  },
};
