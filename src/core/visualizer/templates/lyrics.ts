import { wrapText } from '../../text/text';
import { lineAt } from '../lyrics';
import { count, percent, toggle, type VisualTemplate } from '../template';

const SLIDE = 0.35;

export const lyrics: VisualTemplate = {
  id: 'lyrics',
  name: 'Lyrics',
  uses: ['lines', 'words'],
  params: [percent('size', 'Letter size', 0.09, 0.02, 0.3), count('around', 'Lines before and after', 2, 0, 5), percent('pulse', 'Pulse', 0.4), percent('dim', 'Other lines', 0.35), toggle('fill', 'Fill while singing', 1)],
  draw({ context, width, height, since, sound, settings, param, mix, font }) {
    const { lines } = settings;
    const current = lineAt(lines, since * 1e6);
    const size = height * param('size');
    context.font = font(size);
    context.textBaseline = 'middle';
    context.textAlign = 'center';
    context.textRendering = 'geometricPrecision';
    if (current < 0) {
      // The title, until the singing begins.
      const until = lines[0] ? lines[0].time / 1e6 - since : Infinity;
      const title = wrapText(settings.words.content, width * 0.86, (part) => context.measureText(part).width);
      context.fillStyle = mix(0);
      context.globalAlpha = Math.max(0, Math.min(1, until / SLIDE));
      title.forEach((part, row) => context.fillText(part, width / 2, height / 2 + (row - (title.length - 1) / 2) * size * 1.25));
      return;
    }
    const rows = (text: string) => wrapText(text, width * 0.86, (part) => context.measureText(part).width);
    const line = size * 1.25;
    const blockHeight = (index: number) => rows(lines[index]?.text ?? '').length * line + size * 0.35;
    const started = since - (lines[current]?.time ?? 0) / 1e6;
    // Slides from the place of the line before.
    const shown = Math.min(1, started / SLIDE);
    const eased = 1 - (1 - shown) ** 3;
    const around = param('around');
    const heightNow = blockHeight(current);
    const slide = current > 0 ? (1 - eased) * ((blockHeight(current - 1) + heightNow) / 2) : 0;
    const drawBlock = (index: number, middle: number) => {
      const entry = lines[index];
      if (!entry?.text) return;
      const isCurrent = index === current;
      const distance = Math.abs(index - current);
      const strength = isCurrent ? param('dim') + (1 - param('dim')) * eased : index === current - 1 ? 1 + (param('dim') - 1) * eased : param('dim');
      const far = distance > 1 ? 1 - (distance - 1) / (around + 1) : 1;
      const parts = rows(entry.text);
      context.save();
      context.translate(width / 2, middle);
      if (isCurrent) context.scale(1 + sound.kick * param('pulse') * 0.12, 1 + sound.kick * param('pulse') * 0.12);
      context.globalAlpha = Math.max(0, strength * far);
      const end = (lines[index + 1]?.time ?? entry.time + 4e6) / 1e6;
      const sung = Math.min(1, started / Math.max(0.2, (end - entry.time / 1e6) * 0.9));
      let left = sung * parts.length;
      parts.forEach((part, row) => {
        const y = (row - (parts.length - 1) / 2) * line;
        context.fillStyle = '#ffffff';
        context.fillText(part, 0, y);
        if (isCurrent) {
          const wide = context.measureText(part).width;
          const share = param('fill') === 1 ? Math.max(0, Math.min(1, left)) : 1;
          context.save();
          context.beginPath();
          context.rect(-wide / 2, y - line / 2, wide * share, line);
          context.clip();
          const paint = context.createLinearGradient(-wide / 2, 0, wide / 2, 0);
          for (const stop of [0, 0.5, 1]) paint.addColorStop(stop, mix(stop));
          context.fillStyle = paint;
          context.fillText(part, 0, y);
          context.restore();
        }
        left -= 1;
      });
      context.restore();
    };
    const center = height / 2 + slide;
    drawBlock(current, center);
    let [up, down] = [center - heightNow / 2, center + heightNow / 2];
    for (let step = 1; step <= around; step++) {
      if (current - step >= 0) {
        const tall = blockHeight(current - step);
        drawBlock(current - step, up - tall / 2);
        up -= tall;
      }
      if (current + step < lines.length) {
        const tall = blockHeight(current + step);
        drawBlock(current + step, down + tall / 2);
        down += tall;
      }
    }
  },
};
