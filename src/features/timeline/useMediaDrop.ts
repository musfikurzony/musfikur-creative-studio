import { useState, type DragEvent } from 'react';
import type { Project } from '@/core/project/schema';
import { clipEnd, type Track } from '@/core/timeline/timeline';
import type { TrackKind } from '@/core/timeline/tracks';
import { secondsToMicros } from '@/core/time/micros';
import { droppedFiles } from '@/features/media/importMedia';
import { usePlaybackStore } from '@/stores/playbackStore';
import { DRAGGED_ASSET, dropAsset, dropFiles } from './addFiles';

const SNAP_PIXELS = 10;

interface Options {
  project: Project;
  zoom: number;
  viewport: HTMLElement | null;
  soundOnly: boolean;
  trackAt(clientY: number): Track | undefined;
}

interface Spot {
  start: number;
  trackId: string | undefined;
  /** The empty lane under the pointer. */
  kind: TrackKind | undefined;
}

/** Puts files on the timeline that are dragged from the list or from the computer. */
export function useMediaDrop({ project, zoom, viewport, soundOnly, trackAt }: Options) {
  const [spot, setSpot] = useState<Spot>();
  const takes = ({ dataTransfer: { types } }: DragEvent) => types.includes('Files') || types.includes(DRAGGED_ASSET);

  function spotAt(event: DragEvent): Spot {
    const lane = (event.target as HTMLElement).closest<HTMLElement>('[data-testid^=empty-lane-]')?.dataset['testid'];
    const where = { trackId: trackAt(event.clientY)?.id, kind: lane?.replace('empty-lane-', '') as TrackKind | undefined };
    // The first file belongs at the beginning, wherever it lands.
    if (!viewport || project.clips.length === 0) return { ...where, start: 0 };
    const time = Math.max(0, secondsToMicros((event.clientX - viewport.getBoundingClientRect().left + viewport.scrollLeft) / zoom));
    const edges = [0, usePlaybackStore.getState().getPosition(), ...project.clips.flatMap((clip) => [clip.start, clipEnd(clip)])];
    const nearest = edges.reduce((best, edge) => (Math.abs(edge - time) < Math.abs(best - time) ? edge : best));
    return { ...where, start: Math.abs(nearest - time) <= (SNAP_PIXELS / zoom) * 1e6 ? nearest : time };
  }

  return {
    spot,
    handlers: {
      onDragOver(event: DragEvent) {
        if (!takes(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        const next = spotAt(event);
        if (next.start !== spot?.start || next.trackId !== spot.trackId || next.kind !== spot.kind) setSpot(next);
      },
      onDragLeave(event: DragEvent) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSpot(undefined);
      },
      onDrop(event: DragEvent) {
        if (!takes(event)) return;
        event.preventDefault();
        setSpot(undefined);
        const target = spotAt(event);
        const assetId = event.dataTransfer.getData(DRAGGED_ASSET);
        if (assetId) void dropAsset(project.id, assetId, target, soundOnly);
        else void dropFiles(project.id, droppedFiles(event.dataTransfer), target, soundOnly);
      },
    },
  };
}
