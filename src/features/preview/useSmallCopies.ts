import { useEffect } from 'react';
import type { Project } from '@/core/project/schema';
import { useMediaStore } from '@/stores/mediaStore';
import { useSmallCopyStore } from '@/stores/smallCopyStore';
import { useUiStore } from '@/stores/uiStore';

/** Has smaller copies made of the large videos in a project, unless the user has turned that off. */
export function useSmallCopies({ assets }: Project): void {
  const items = useMediaStore((state) => state.items);
  const wanted = useUiStore((state) => state.smallCopies);
  useEffect(() => {
    const used = new Set(assets.map(({ id }) => id));
    if (wanted) void useSmallCopyStore.getState().ensure(items.filter(({ id }) => used.has(id)));
  }, [assets, items, wanted]);
}
