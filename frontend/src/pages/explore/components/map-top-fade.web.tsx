import type { CSSProperties, PropsWithChildren } from 'react';

// Capas de desenfoque creciente: cada una aparece más arriba que la anterior, así que la
// intensidad sube poco a poco desde el borde inferior de la franja hasta el superior.
const PROGRESSIVE_BLURS = [1, 2, 4, 8, 14, 22];
const edges = {
  top: { direction: 'to top', placement: { top: 0, left: 0, right: 0 }, dimension: 'height' },
  right: { direction: 'to right', placement: { top: 0, right: 0, bottom: 0 }, dimension: 'width' },
  bottom: { direction: 'to bottom', placement: { bottom: 0, left: 0, right: 0 }, dimension: 'height' },
  left: { direction: 'to left', placement: { top: 0, bottom: 0, left: 0 }, dimension: 'width' },
} satisfies Record<string, { direction: string; placement: CSSProperties; dimension: 'width' | 'height' }>;

export function ProgressiveMapBlur({ edge, size, children }: PropsWithChildren<{ edge: keyof typeof edges; size: number }>) {
  const { direction, placement, dimension } = edges[edge];
  return (
    <div aria-hidden="true" style={{ position: 'absolute', ...placement, [dimension]: size, pointerEvents: 'none' }}>
      {PROGRESSIVE_BLURS.map((blur, index) => {
        const from = (index / PROGRESSIVE_BLURS.length) * 100;
        const to = ((index + 1) / PROGRESSIVE_BLURS.length) * 100;
        const mask = `linear-gradient(${direction}, transparent ${from}%, black ${to}%)`;
        return <div key={blur} className="incident-map-progressive-blur" style={{
          position: 'absolute', inset: 0,
          backdropFilter: `blur(${blur}px)`, WebkitBackdropFilter: `blur(${blur}px)`,
          maskImage: mask, WebkitMaskImage: mask,
        }} />;
      })}
      {children && <div style={{ position: 'absolute', inset: 0 }}>{children}</div>}
    </div>
  );
}

export function MapTopFade({ height, progressive = false, children }: PropsWithChildren<{ height: number; progressive?: boolean }>) {
  if (progressive) return <ProgressiveMapBlur edge="top" size={height}>{children}</ProgressiveMapBlur>;
  return <div aria-hidden="true" className="incident-map-top-fade" style={{
    position: 'absolute', top: 0, left: 0, right: 0, height, pointerEvents: 'none',
    backdropFilter: 'var(--map-edge-blur, blur(20px))',
    WebkitBackdropFilter: 'var(--map-edge-blur, blur(20px))',
  }}>
    {children}
  </div>;
}
