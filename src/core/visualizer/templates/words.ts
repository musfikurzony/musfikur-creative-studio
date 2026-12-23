import { percent, toggle, type VisualTemplate } from '../template';

export const words: VisualTemplate = {
  id: 'words',
  name: 'Dancing text',
  uses: ['words', 'colorBy'],
  params: [percent('size', 'Letter size', 0.16, 0.02, 0.6), percent('jump', 'Jump', 0.5), percent('grow', 'Grow', 0.35), percent('tilt', 'Tilt', 0.15), toggle('whole', 'Move as one', 0)],
  draw({ context, width, height, sound, settings, param, color, font }) {
    const lines = settings.words.content.split('\n');
    context.textBaseline = 'middle';
    context.textAlign = 'center';
    context.textRendering = 'geometricPrecision';
    const measure = (size: number) => {
      context.font = font(size);
      return Math.max(1, ...lines.map((line) => context.measureText(line).width));
    };
    const wanted = height * param('size');
    // Long lines are made smaller instead of running out of the picture.
    const size = wanted * Math.min(1, (width * 0.92) / measure(wanted));
    context.font = font(size);
    const letters = lines.reduce((sum, line) => sum + [...line].length, 0);
    const values = sound.bands(Math.max(1, letters));
    const together = param('whole') === 1;
    let index = 0;
    lines.forEach((line, row) => {
      const y = height / 2 + (row - (lines.length - 1) / 2) * size * 1.25;
      let before = '';
      const start = width / 2 - context.measureText(line).width / 2;
      for (const letter of line) {
        // Measured together, so that the distances between letters stay right.
        const x = start + (context.measureText(before + letter).width + context.measureText(before).width) / 2;
        before += letter;
        const value = together ? sound.kick : (values[index] as number);
        context.save();
        context.translate(x, y - value * param('jump') * size * 0.7);
        if (together) context.translate(width / 2 - x, 0);
        context.scale(1 + value * param('grow') * 0.8, 1 + value * param('grow') * 0.8);
        context.rotate((index % 2 ? 1 : -1) * value * param('tilt') * 0.8 * (together ? 0 : 1));
        if (together) context.translate(x - width / 2, 0);
        context.fillStyle = color(letters > 1 ? index / (letters - 1) : 0, value);
        context.fillText(letter, 0, 0);
        context.restore();
        index += 1;
      }
    });
  },
};
