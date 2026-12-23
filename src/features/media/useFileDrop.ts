import { useRef, useState, type DragEvent } from 'react';
import { droppedFiles } from './importMedia';

/** Takes files that are dropped on an element, and tells whether some are above it now. */
export function useFileDrop(onFiles: (files: File[], event: DragEvent) => void) {
  // Counts nested enter and leave events, which fire for every child element.
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  // Something inside may have taken them already.
  const hasFiles = (event: DragEvent) => !event.defaultPrevented && event.dataTransfer.types.includes('Files');

  return {
    dragging,
    dropProps: {
      onDragEnter(event: DragEvent) {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current += 1;
        setDragging(true);
      },
      onDragOver(event: DragEvent) {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      },
      onDragLeave(event: DragEvent) {
        if (!hasFiles(event)) return;
        depth.current -= 1;
        if (depth.current <= 0) {
          depth.current = 0;
          setDragging(false);
        }
      },
      onDrop(event: DragEvent) {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        onFiles(droppedFiles(event.dataTransfer), event);
      },
    },
  };
}
