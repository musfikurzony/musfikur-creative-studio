import { mirrored, percent, toggle, type VisualTemplate } from '../template';

export const cover: VisualTemplate = {
  id: 'cover',
  name: 'Album cover',
  uses: ['image'],
  params: [percent('size', 'Size', 0.5, 0.1, 0.9), percent('pulse', 'Pulse', 0.4), percent('reach', 'Bars around it', 0.35), toggle('disc', 'Turning record', 1), percent('corner', 'Round corners', 0.08, 0, 0.5)],
  draw({ context, width, height, sound, param, mix, clock, image }) {
    const unit = Math.min(width, height);
    const disc = param('disc') === 1;
    const side = unit * param('size') * (1 + sound.kick * param('pulse') * 0.18);
    const half = side / 2;
    context.translate(width / 2, height / 2);
    if (param('reach') > 0) {
      const values = mirrored(sound.bands(disc ? 60 : 40));
      const thickness = (disc ? Math.PI * side : side * 4) / values.length;
      context.lineCap = 'round';
      context.lineWidth = thickness * 0.5;
      values.forEach((value, i) => {
        const at = (i + 0.5) / values.length;
        const length = value * unit * param('reach') * 0.5;
        context.strokeStyle = mix(1 - Math.abs(at - 0.5) * 2);
        context.save();
        context.rotate(at * 2 * Math.PI + Math.PI / 2);
        // For a square cover, the bars start at its edge.
        const angle = at * 2 * Math.PI + Math.PI / 2;
        const edge = disc ? half : half / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
        context.beginPath();
        context.moveTo(edge + unit * 0.012, 0);
        context.lineTo(edge + unit * 0.012 + length, 0);
        context.stroke();
        context.restore();
      });
    }
    context.save();
    if (disc) context.rotate(clock * 0.8);
    context.beginPath();
    if (disc) context.arc(0, 0, half, 0, 2 * Math.PI);
    else context.roundRect(-half, -half, side, side, side * param('corner'));
    context.clip();
    if (!image(-half, -half, side)) {
      const paint = context.createLinearGradient(-half, -half, half, half);
      for (const stop of [0, 0.5, 1]) paint.addColorStop(stop, mix(stop));
      context.fillStyle = paint;
      context.fillRect(-half, -half, side, side);
    }
    if (disc) {
      context.strokeStyle = 'rgb(0 0 0 / 0.16)';
      context.lineWidth = side * 0.004;
      for (let ring = 0.24; ring < 0.5; ring += 0.045) {
        context.beginPath();
        context.arc(0, 0, side * ring, 0, 2 * Math.PI);
        context.stroke();
      }
      context.fillStyle = '#0c0c0e';
      context.beginPath();
      context.arc(0, 0, side * 0.045, 0, 2 * Math.PI);
      context.fill();
    }
    context.restore();
  },
};
