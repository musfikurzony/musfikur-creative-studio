import { useEffect, useState } from 'react';
import { getStorageSpace, type StorageSpace } from '@/services/storage/storageSpace';
import { useMediaStore } from '@/stores/mediaStore';
import { formatBytes } from './formatMedia';

export function StorageMeter() {
  const items = useMediaStore((state) => state.items);
  const [space, setSpace] = useState<StorageSpace>();

  useEffect(() => {
    let active = true;
    void getStorageSpace().then((next) => active && setSpace(next));
    return () => {
      active = false;
    };
  }, [items]);

  const libraryBytes = items.reduce((total, item) => total + item.sizeBytes, 0);
  return (
    <p className="text-[13px] text-muted">
      {items.length === 1 ? '1 file' : `${items.length} files`}, {formatBytes(libraryBytes)}
      {space && `. About ${formatBytes(space.available)} free in this browser.`}
    </p>
  );
}
