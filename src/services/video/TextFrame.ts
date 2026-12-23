import { wrapText, type TextStyle } from '@/core/text/text';
import type { Size } from '@/core/timeline/placement';
import { fontFamily } from './fonts';
import type { Context2D, PictureFrame } from './openPicture';

const fontOf = ({ bold, italic, font }: TextStyle, pixels: number) => `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${pixels}px ${fontFamily(font)}`;

let measuring: OffscreenCanvasRenderingContext2D | null | undefined;

/**
 * A text as a picture. It is drawn afresh at whatever size it is needed, so its edges are always sharp.
 * All its measures come from the size of the project's canvas, never from the screen, so that lines
 * break in the same places in the preview and in a finished video. Its typeface must be loaded before.
 */
export class TextFrame implements PictureFrame {
  readonly width: number;
  readonly height: number;
  private readonly style: TextStyle;
  private readonly written: number;
  private readonly lines: { text: string; x: number; y: number }[];
  private readonly letterSize: number;

  /** `written` is how much of the text is there yet, from 0 to 1. */
  constructor(style: TextStyle, canvas: Size, written = 1) {
    this.style = style;
    this.written = written;
    const size = (this.letterSize = style.size * canvas.height);
    measuring ??= new OffscreenCanvas(1, 1).getContext('2d');
    if (!measuring) throw new Error('Text can’t be drawn by this browser.');
    const context = measuring;
    context.font = fontOf(style, size);
    context.textRendering = 'geometricPrecision';
    const measure = (text: string) => context.measureText(text).width;
    const lines = wrapText(style.content, style.width * canvas.width, measure);
    const widths = lines.map(measure);
    // Room around the letters, for the box, the outline and strokes that reach out.
    const [padX, padY] = [size * 0.35, size * 0.2];
    const inner = Math.max(size * 0.5, ...widths);
    const line = size * style.lineHeight;
    this.width = inner + 2 * padX;
    this.height = size * 1.2 + line * (lines.length - 1) + 2 * padY;
    const slack = { left: 0, center: 0.5, right: 1 }[style.align];
    this.lines = lines.map((text, index) => ({ text, x: padX + (inner - (widths[index] ?? 0)) * slack, y: padY + size * 0.95 + line * index }));
  }

  draw(context: Context2D, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
    // Letters, outline and box fade as one picture, so they must not show through each other.
    if (context.globalAlpha < 1) {
      const { width, height } = context.canvas;
      const whole = new OffscreenCanvas(width, height);
      const inner = whole.getContext('2d');
      if (!inner) return;
      inner.setTransform(context.getTransform());
      this.draw(inner, sx, sy, sw, sh, dx, dy, dw, dh);
      context.save();
      context.resetTransform();
      context.drawImage(whole, 0, 0);
      context.restore();
      return;
    }
    const { style, letterSize: size } = this;
    context.save();
    context.beginPath();
    context.rect(dx, dy, dw, dh);
    if (sw < this.width || sh < this.height) context.clip();
    context.translate(dx, dy);
    context.scale(dw / sw, dh / sh);
    context.translate(-sx, -sy);
    if (style.box.opacity > 0) {
      context.globalAlpha = style.box.opacity;
      context.fillStyle = style.box.color;
      context.beginPath();
      context.roundRect(0, 0, this.width, this.height, size * 0.12);
      context.fill();
      context.globalAlpha = 1;
    }
    context.font = fontOf(style, size);
    // Without this, small letters are moved onto whole pixels and the preview differs from the finished picture.
    context.textRendering = 'geometricPrecision';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    let left = Math.round(this.written * this.lines.reduce((sum, { text }) => sum + text.length, 0));
    const written = this.lines.flatMap(({ text, x, y }) => {
      const part = text.slice(0, left);
      left = Math.max(0, left - text.length);
      return part ? [{ text: part, x, y }] : [];
    });
    if (style.shadow > 0) {
      // Browsers measure shadows in pixels of the canvas, whatever its scale.
      const { a, b } = context.getTransform();
      const scale = Math.hypot(a, b) * size;
      context.shadowColor = `rgb(0 0 0 / ${style.shadow})`;
      context.shadowBlur = scale * 0.14;
      context.shadowOffsetY = scale * 0.04;
    }
    if (style.outline.width > 0) {
      context.strokeStyle = style.outline.color;
      context.lineWidth = style.outline.width * size * 2;
      for (const { text, x, y } of written) context.strokeText(text, x, y);
      context.shadowColor = 'transparent';
    }
    context.fillStyle = style.color;
    for (const { text, x, y } of written) context.fillText(text, x, y);
    context.restore();
  }

  close() {
    // Holds no memory of its own.
  }
}
