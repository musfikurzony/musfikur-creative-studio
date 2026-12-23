const BARS = [
  { x: 4.5, y: 5.5, length: 13, color: '#7cc4a0' },
  { x: 8.25, y: 8, length: 6, color: '#7dbbc0' },
  { x: 12, y: 11, length: 6, color: '#7fb0e3' },
  { x: 15.75, y: 8, length: 6, color: '#98a5e2' },
  { x: 19.5, y: 5.5, length: 13, color: '#b19ae0' },
];

/** An M drawn as audio levels. Keep in step with public/favicon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" strokeWidth="2.4" strokeLinecap="round">
      {BARS.map(({ x, y, length, color }) => (
        <path key={x} d={`M${x} ${y}v${length}`} stroke={color} />
      ))}
    </svg>
  );
}
