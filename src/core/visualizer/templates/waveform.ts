import { count, percent, type VisualTemplate } from '../template';

export const waveform: VisualTemplate = {
  id: 'waveform',
  name: 'Waveform',
  uses: ['colorBy'],
  params: [{ key: 'seconds', label: 'Seconds shown', min: 1, max: 12, step: 0.5, initial: 4, as: 'seconds' }, count('density', 'Bars a second', 24, 5, 60), percent('height', 'Height', 0.5, 0.05, 1), percent('thick', 'Thickness', 0.55, 0.05, 1), percent('ahead', 'What comes next', 0.35)],
  reach: (param) => ({ before: param('seconds') / 2 + 0.3, after: param('seconds') / 2 + 0.3 }),
  draw({ context, width, height, time, sound, param, color }) {
    const [seconds, perSecond] = [param('seconds'), param('density')];
    const slot = width / (seconds * perSecond);
    const bar = Math.max(1, slot * param('thick'));
    const first = Math.floor((time - seconds / 2) * perSecond) - 1;
    for (let index = first; index <= first + seconds * perSecond + 3; index++) {
      const x = width / 2 + ((index + 0.5) / perSecond - time) * perSecond * slot;
      const value = index < 0 ? 0 : sound.peak(index, perSecond);
      const played = x <= width / 2;
      context.globalAlpha = played ? 1 : param('ahead');
      // The part that is heard now stands out.
      const now = Math.max(0, 1 - Math.abs(x - width / 2) / (width * 0.06));
      const size = Math.max(bar, value * height * param('height') * (1 + now * sound.kick * 0.5));
      context.fillStyle = color(x / width, value);
      context.beginPath();
      context.roundRect(x - bar / 2, (height - size) / 2, bar, size, bar / 2);
      context.fill();
    }
    context.globalAlpha = 1;
  },
};
