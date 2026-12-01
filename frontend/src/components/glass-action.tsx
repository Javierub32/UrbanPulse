import { forwardRef } from 'react';
import { Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { GlassSurface } from '@/components/glass-surface';
import { useTheme } from '@/hooks/use-theme';

/** Acción de cristal compartida; conserva el contenido y los estados del Pressable. */
export const GlassAction = forwardRef<View, PressableProps>(function GlassAction({ children, style, ...props }, ref) {
  const theme = useTheme();
  return (
    <Pressable
      {...props}
      ref={ref}
      style={(state) => [styles.action, typeof style === 'function' ? style(state) : style, (state.pressed || props.disabled) && styles.inactive]}>
      {(state) => {
        const currentStyle = StyleSheet.flatten(typeof style === 'function' ? style(state) : style);
        const radius = currentStyle?.borderRadius ?? 18;
        const background = props.accessibilityState?.selected && typeof currentStyle?.backgroundColor === 'string'
          ? currentStyle.backgroundColor : theme.glass;
        return (
          <>
            <GlassSurface
              pointerEvents="none"
              aria-hidden
              variant="clear"
              style={[StyleSheet.absoluteFill, styles.surface, { borderRadius: radius, backgroundColor: background, borderColor: theme.glassEdge }]}
            />
            {typeof children === 'function' ? children(state) : children}
          </>
        );
      }}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  action: { minHeight: 40, paddingHorizontal: 10, justifyContent: 'center' },
  inactive: { opacity: 0.6 },
  surface: { borderWidth: 1, borderCurve: 'continuous' },
});
