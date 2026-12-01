import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { View, type ViewProps } from 'react-native';
import { useTheme } from '@/hooks/use-theme';

export type GlassSurfaceProps = ViewProps & {
  variant?: 'frosted' | 'clear';
  effect?: { tint?: string; disabled?: boolean; trigger?: string };
};

export function GlassSurface({ style, children, variant: _variant, effect: _effect, ...props }: GlassSurfaceProps) {
  const theme = useTheme();
  if (isLiquidGlassAvailable()) return <GlassView {...props} glassEffectStyle="regular" style={style}>{children}</GlassView>;
  return <View {...props} style={[{ backgroundColor: theme.surface }, style]}>{children}</View>;
}
