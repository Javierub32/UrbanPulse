import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type AccessibilityRole, type ViewProps } from 'react-native';

import { GlassSurface } from '@/components/glass-surface';
import { useTheme } from '@/hooks/use-theme';

type GlassChipProps = {
  label: string;
  onPress: () => void;
  /** Con `selected` definido la píldora actúa como opción (radio); sin él, como botón. */
  selected?: boolean;
  /** Cristal más transparente, para controles que flotan directamente sobre el mapa. */
  clear?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  nativeID?: string;
  children?: ReactNode;
};

export function GlassFilterGroup({ children, ...props }: ViewProps) {
  const theme = useTheme();
  const groupRef = useRef<View>(null);
  const lensRef = useRef<View>(null);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const group = groupRef.current as unknown as HTMLElement | null;
    const lens = lensRef.current as unknown as HTMLElement | null;
    if (!group || !lens || typeof lens.animate !== 'function' || typeof ResizeObserver === 'undefined') return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let selected: HTMLElement | null = null;
    let animation: Animation | undefined;

    function positionLens(animate: boolean) {
      if (!group || !lens) return;
      const next = group.querySelector<HTMLElement>(':scope > [data-glass-filter-chip][aria-checked="true"]');
      if (!next || !next.offsetWidth) {
        animation?.cancel();
        delete group.dataset.glassTravel;
        selected = null;
        return;
      }

      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = next;
      const center = `translate(${x}px, ${y}px)`;
      if (selected === next && lens.style.transform === center && lens.style.width === `${width}px` && lens.style.height === `${height}px`) return;
      const previous = selected && lens.getBoundingClientRect();
      animation?.cancel();
      Object.assign(lens.style, { transform: center, width: `${width}px`, height: `${height}px` });
      group.dataset.glassTravel = '';
      if (previous && selected !== next && animate && !reduceMotion.matches) {
        const target = lens.getBoundingClientRect();
        const start = `translate(${x + previous.left - target.left}px, ${y + previous.top - target.top}px) scale(${previous.width / target.width}, ${previous.height / target.height})`;
        animation = lens.animate(
          [{ transform: start }, { transform: center }],
          { duration: 320, easing: 'cubic-bezier(.2, .85, .25, 1)' },
        );
      }
      selected = next;
    }

    const changes = new MutationObserver(() => positionLens(true));
    changes.observe(group, { subtree: true, attributes: true, attributeFilter: ['aria-checked'], childList: true });
    const sizes = new ResizeObserver(() => positionLens(false));
    sizes.observe(group);
    for (const chip of group.children) if (chip !== lens) sizes.observe(chip);
    const preferenceChanged = () => animation?.cancel();
    reduceMotion.addEventListener('change', preferenceChanged);
    positionLens(false);
    return () => {
      changes.disconnect();
      sizes.disconnect();
      reduceMotion.removeEventListener('change', preferenceChanged);
      animation?.cancel();
      delete group.dataset.glassTravel;
    };
  }, []);

  return (
    <View {...props} ref={groupRef} className={Platform.OS === 'web' ? 'glass-filter-group' : undefined}>
      {Platform.OS === 'web' && (
        <View ref={lensRef} aria-hidden pointerEvents="none" className="glass-filter-lens" style={{ backgroundColor: theme.softAccent }} />
      )}
      {children}
    </View>
  );
}

/** Píldora de cristal de los filtros: la comparten la app ciudadana y el panel municipal. */
export function GlassChip({ label, onPress, selected, clear = false, accessibilityRole, accessibilityLabel, accessibilityHint, nativeID, children }: GlassChipProps) {
  const t = useTheme();
  const option = selected !== undefined;
  const role = accessibilityRole ?? (option ? 'radio' : 'button');
  const chipStyle = [styles.chip, {
    backgroundColor: selected ? t.filterGlassActive : clear ? t.filterGlassClear : t.filterGlass,
    borderColor: selected ? t.filterGlassActive : t.glassEdge,
  }];
  const contents = (
    <>
      <Text className={Platform.OS === 'web' ? 'glass-filter-label' : undefined} style={[styles.chipText, { color: selected ? t.accentContrast : t.ink }]}>{label}</Text>
      {children}
    </>
  );
  return (
    <Pressable
      {...(Platform.OS === 'web' && { dataSet: { glassFilterChip: '' } })}
      nativeID={nativeID}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { checked: selected } : undefined}
      aria-checked={role === 'radio' ? selected : undefined}
      {...(Platform.OS === 'web' && role === 'button' && option && { 'aria-pressed': selected })}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {selected ? <View className={Platform.OS === 'web' ? 'glass-selection' : undefined} style={chipStyle}>{contents}</View> : (
        <GlassSurface variant={clear ? 'clear' : undefined} style={chipStyle}>{contents}</GlassSurface>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 40, borderRadius: 22, paddingHorizontal: 14, borderWidth: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', alignItems: 'center', boxShadow: '0 3px 10px rgba(15, 56, 58, 0.08)' },
  chipText: { fontSize: 13, fontWeight: '600' },
});
