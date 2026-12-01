import { GlassSurface } from '@/components/glass-surface';
import type { GlassPanelProps } from './glass-panel';

export function GlassPanel({ radius = 24, tone, style, children, ...props }: GlassPanelProps) {
  const backgroundColor = tone === 'dark' ? 'rgba(45, 51, 59, .48)' : 'rgba(246, 252, 249, .35)';

  return (
    <GlassSurface
      {...props}
      variant="clear"
      style={[{ borderRadius: radius, borderCurve: 'continuous', backgroundColor }, style]}
    >
      {children}
    </GlassSurface>
  );
}
