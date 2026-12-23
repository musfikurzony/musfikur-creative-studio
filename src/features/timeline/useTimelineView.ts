import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clampZoom, END_SPACE, fitZoom, scrollForZoom, ZOOM_STEP } from './zoom';

/** The visible part is told in steps of this many pixels, so that scrolling a little redraws nothing. */
const SCROLL_STEP = 256;

/**
 * Zoom and scroll position of the timeline, and which part of it is visible.
 * `shownSeconds` differs from the project's duration while a clip is dragged past the end.
 */
export function useTimelineView(durationSeconds: number, shownSeconds: number) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  /** Undefined means "fit", which follows the project's length and the panel's size. */
  const [chosenZoom, setChosenZoom] = useState<number>();
  const pendingScroll = useRef<number>(undefined);

  const fit = fitZoom(durationSeconds, width);
  const zoom = chosenZoom ?? fit;
  const contentWidth = Math.max(width, shownSeconds * zoom + END_SPACE);

  useEffect(() => {
    if (!viewport) return;
    const observer = new ResizeObserver(() => setWidth(viewport.clientWidth));
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [viewport]);

  // The content must have its new width before it can be scrolled to the right place.
  useLayoutEffect(() => {
    if (viewport && pendingScroll.current !== undefined) viewport.scrollTo({ left: pendingScroll.current });
    pendingScroll.current = undefined;
  }, [viewport, zoom]);

  const zoomTo = useCallback(
    (next: number, anchorX = width / 2) => {
      const target = clampZoom(next, fit);
      pendingScroll.current = scrollForZoom(viewport?.scrollLeft ?? 0, anchorX, zoom, target);
      setChosenZoom(target);
    },
    [fit, viewport, width, zoom],
  );

  // React cannot cancel wheel events, and without that the browser would zoom the whole page.
  useEffect(() => {
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(zoom * Math.exp(-event.deltaY / 300), event.clientX - viewport.getBoundingClientRect().left);
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewport, zoom, zoomTo]);

  return {
    viewport,
    setViewport,
    width,
    /** What is on screen and a little more, in pixels. */
    visibleFrom: scrollLeft,
    visibleTo: scrollLeft + Math.ceil(width / SCROLL_STEP + 1) * SCROLL_STEP,
    onScroll: () => setScrollLeft(Math.floor((viewport?.scrollLeft ?? 0) / SCROLL_STEP) * SCROLL_STEP),
    zoom,
    fit,
    contentWidth,
    zoomTo,
    zoomIn: () => zoomTo(zoom * ZOOM_STEP),
    zoomOut: () => zoomTo(zoom / ZOOM_STEP),
    /** Stops following the project's length, so the timeline holds still while clips are dragged. */
    holdZoom: () => setChosenZoom(zoom),
    zoomToFit: () => setChosenZoom(undefined),
  };
}
