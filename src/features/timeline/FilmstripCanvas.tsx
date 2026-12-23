import { useEffect, useRef, useState } from 'react';
import type { Clip } from '@/core/timeline/timeline';
import { filmstripSlots } from '@/core/timeline/filmstrip';
import { mediaRepository } from '@/services/storage';
import { filmstrip } from './filmstrips';

interface Props {
  clip: Clip;
  isImage: boolean;
  /** Width divided by height of the picture. */
  aspect: number;
  /** The visible part of the clip in pixels. */
  from: number;
  to: number;
  zoom: number;
  height: number;
}

/** Pictures along a video or image clip. Only those on screen are made and drawn. */
export function FilmstripCanvas({ clip, isImage, aspect, from, to, zoom, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewer] = useState(() => Symbol('clip'));
  const image = useThumbnail(isImage ? clip.assetId : null);
  const width = to - from;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const scale = window.devicePixelRatio || 1;
    const slotWidth = Math.max(16, height * Math.min(3, aspect));
    const slots = filmstripSlots(clip, zoom, slotWidth, from, to);
    const assetId = clip.assetId ?? '';
    const draw = () => {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.scale(scale, scale);
      let drawn = 0;
      for (const { x, time } of slots) {
        const picture = isImage ? image : filmstrip.get({ assetId, time });
        if (!picture) continue;
        context.drawImage(picture, x - from, 0, slotWidth, height);
        drawn += 1;
      }
      canvas.dataset['drawn'] = `${drawn}/${slots.length}`;
    };
    draw();
    if (isImage) return;
    filmstrip.watch(viewer, slots.map(({ time }) => ({ assetId, time })), draw);
    return () => filmstrip.unwatch(viewer);
  }, [clip, isImage, image, aspect, from, to, width, zoom, height, viewer]);

  return <canvas ref={canvasRef} data-testid="filmstrip" aria-hidden="true" className="block" style={{ width, height }} />;
}

function useThumbnail(assetId: string | null) {
  const [bitmap, setBitmap] = useState<ImageBitmap>();
  useEffect(() => {
    if (assetId === null) return;
    let active = true;
    let made: ImageBitmap | undefined;
    void mediaRepository
      .getThumbnail(assetId)
      .then((blob) => blob && createImageBitmap(blob))
      .then(
        (next) => {
          made = next;
          if (active) setBitmap(next);
          else next?.close();
        },
        () => undefined,
      );
    return () => {
      active = false;
      setBitmap(undefined);
      made?.close();
    };
  }, [assetId]);
  return bitmap;
}
