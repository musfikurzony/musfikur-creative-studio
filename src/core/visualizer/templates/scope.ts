import { percent, toggle, type VisualTemplate } from '../template';

export const scope: VisualTemplate = {
  id: 'scope',
  name: 'Oscilloscope',
  params: [{ key: 'window', label: 'Sound shown', min: 3, max: 60, step: 1, initial: 20, as: 'milliseconds' }, percent('height', 'Height', 0.6, 0.05, 1.5), percent('line', 'Line width', 0.3), toggle('ring', 'As a circle', 0), toggle('grid', 'Grid', 0)],
  draw({ context, width, height, sound, param, mix }) {
    const unit = Math.min(width, height);
    const points = 400;
    const values = sound.wave(points, param('window') / 1000);
    if (param('grid') === 1) {
      context.strokeStyle = mix(0.5, 0.18);
      context.lineWidth = unit * 0.0015;
      context.beginPath();
      for (let i = 1; i < 10; i++) {
        context.moveTo((width * i) / 10, 0);
        context.lineTo((width * i) / 10, height);
        context.moveTo(0, (height * i) / 10);
        context.lineTo(width, (height * i) / 10);
      }
      context.stroke();
    }
    const paint = context.createLinearGradient(0, 0, width, 0);
    for (const stop of [0, 0.5, 1]) paint.addColorStop(stop, mix(stop));
    context.strokeStyle = paint;
    context.lineJoin = 'round';
    context.lineWidth = unit * (0.0015 + param('line') * 0.015);
    context.beginPath();
    const most = (height / 2) * param('height');
    if (param('ring') === 1) {
      const radius = unit * 0.25;
      // The ends are faded into each other, so that the circle closes.
      const blend = points / 8;
      for (let i = 0; i <= points; i++) {
        const own = values[i % points] as number;
        const share = i < blend ? 0.5 + i / blend / 2 : i > points - blend ? 0.5 + (points - i) / blend / 2 : 1;
        const other = values[(points - i) % points] as number;
        const distance = radius + (own * share + other * (1 - share)) * most * 0.5;
        const angle = (i / points) * 2 * Math.PI - Math.PI / 2;
        context.lineTo(width / 2 + Math.cos(angle) * distance, height / 2 + Math.sin(angle) * distance);
      }
      context.closePath();
    } else values.forEach((value, i) => context.lineTo((i / (points - 1)) * width, height / 2 - value * most));
    context.stroke();
  },
};
