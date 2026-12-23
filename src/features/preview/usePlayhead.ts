import { useEffect, useState } from 'react';
import { usePlaybackStore } from '@/stores/playbackStore';

const now = () => {
  const { getScrub, getPosition } = usePlaybackStore.getState();
  return getScrub() ?? getPosition();
};

/** The position of the playhead, for panels that show values at that moment. Not for animation: it follows ten times a second. */
export function usePlayhead(active: boolean): number {
  const [position, setPosition] = useState(now);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setPosition(now()), 100);
    return () => clearInterval(timer);
  }, [active]);
  return position;
}
