/** The project's canvas drawn to shape. Stands in for a thumbnail until there is media to show. */
export function FrameOutline({ width, height, size }: { width: number; height: number; size: number }) {
  const scale = size / Math.max(width, height);
  return (
    <span
      aria-hidden="true"
      className="block shrink-0 rounded-sm border-[1.5px] border-current bg-current/8"
      style={{ width: Math.max(4, width * scale), height: Math.max(4, height * scale) }}
    />
  );
}
