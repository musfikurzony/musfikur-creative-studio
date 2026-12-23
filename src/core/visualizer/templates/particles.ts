import { percent, scatter, toggle, type VisualTemplate } from '../template';

const LIFE = 2.4;
const MOST = 14;

/** Every particle is worked out from the moment it was born, so none has to be remembered. */
export const particles: VisualTemplate = {
  id: 'particles',
  name: 'Particles',
  params: [percent('amount', 'Amount', 0.5, 0.05, 1), percent('size', 'Size', 0.35, 0.05, 1), percent('spread', 'Distance', 0.6, 0.1, 1.5), toggle('rise', 'Rise from below', 0), toggle('core', 'Glowing middle', 1)],
  reach: () => ({ before: LIFE + 0.6, after: 0 }),
  draw({ context, width, height, frame, framesPerSecond, sound, settings, param, mix }) {
    const unit = Math.min(width, height);
    const rising = param('rise') === 1;
    const lifetime = Math.round(LIFE * framesPerSecond);
    context.globalCompositeOperation = 'lighter';
    if (param('core') === 1 && !rising) {
      const radius = unit * (0.05 + 0.13 * sound.bass + 0.06 * sound.kick);
      const paint = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, radius);
      paint.addColorStop(0, mix(0, 0.95));
      paint.addColorStop(0.5, mix(0.4, 0.45));
      paint.addColorStop(1, mix(0.6, 0));
      context.fillStyle = paint;
      context.fillRect(width / 2 - radius, height / 2 - radius, radius * 2, radius * 2);
    }
    for (let ago = 0; ago < lifetime; ago++) {
      const born = frame - ago;
      const { level, treble } = sound.past(ago);
      const push = level * 0.6 + sound.kickAt(ago) * 0.9;
      // Fractions count too: a quarter of a particle is one in every fourth frame.
      const wanted = (Math.min(1.5, push) * MOST * param('amount') * 30) / framesPerSecond;
      const total = Math.floor(wanted + scatter(born, 999));
      const age = ago / lifetime;
      for (let i = 0; i < total; i++) {
        const angle = scatter(born, i, 1) * 2 * Math.PI;
        const pace = 0.35 + scatter(born, i, 2) * 0.65;
        const travelled = (1 - (1 - age) ** 2) * pace * (0.4 + push * 0.8) * param('spread') * unit * Math.max(0.2, settings.speed);
        const size = unit * param('size') * (0.004 + scatter(born, i, 3) * 0.018) * (1 - age * 0.6);
        const [x, y] = rising
          ? [scatter(born, i, 4) * width + Math.sin(age * 5 + angle) * unit * 0.04, height + size - travelled * 1.6]
          : [width / 2 + Math.cos(angle) * (unit * 0.05 + travelled), height / 2 + Math.sin(angle) * (unit * 0.05 + travelled)];
        context.globalAlpha = Math.min(1, (1 - age) * 1.4) * (0.5 + treble * 0.5);
        context.fillStyle = mix(scatter(born, i, 5));
        context.beginPath();
        context.arc(x, y, size, 0, 2 * Math.PI);
        context.fill();
      }
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  },
};
