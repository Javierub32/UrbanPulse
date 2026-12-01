import { Construction, Trash2 } from "lucide-react-native";
import type { LngLatLike, Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef, type ComponentType } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { GlassSurface } from "@/components/glass-surface";
import { useTheme } from "@/hooks/use-theme";

const PIN_SIZE = 52;
const WATER = "#bde8ff";
const AMBER = "#ffdc79";

function Fountain({ color }: { color: string }) {
  return (
    <Svg width={27} height={27} viewBox="0 0 24 24">
      <Path d="M4 16h16c-.6 3.1-3.5 4.5-8 4.5S4.6 19.1 4 16ZM12 20.5V23m-3 0h6" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M12 16V6m0 2c-2-4-6-3-7 1m7-1c2-4 6-3 7 1" fill="none" stroke={WATER} strokeWidth={1.7} strokeLinecap="round" />
      <Circle cx={4.5} cy={12} r={1} fill={WATER} />
      <Circle cx={19.5} cy={12} r={1} fill={WATER} />
    </Svg>
  );
}

function StreetLamp({ color }: { color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24">
      <Path d="M4 21h7M7.5 21V7A4 4 0 0 1 11.5 3H16" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M13 3h5l2 4.5h-9L13 3Z" fill={color} />
      <Path d="m12 10-1.1 1.8m4.6-1.6v2.5m3.5-2.7 1.1 1.8" fill="none" stroke={AMBER} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function TrafficLight({ color }: { color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24">
      <Rect x={6.5} y={1.8} width={11} height={20.4} rx={3} fill="none" stroke={color} strokeWidth={1.7} />
      <Circle cx={12} cy={6.8} r={1.8} fill="#ff9e99" />
      <Circle cx={12} cy={12} r={1.8} fill={AMBER} />
      <Circle cx={12} cy={17.2} r={1.8} fill="#8aefba" />
    </Svg>
  );
}

const alerts: { Icon: ComponentType<{ color: string }>; location: LngLatLike }[] = [
  { Icon: Fountain, location: [-4.4335, 36.7166] },
  { Icon: StreetLamp, location: [-4.4215, 36.7215] },
  { Icon: TrafficLight, location: [-4.4039, 36.7218] },
  { Icon: Construction, location: [-4.4281, 36.7275] },
  { Icon: Trash2, location: [-4.431106, 36.712226] },
];

export function LoginMapAlerts({ map }: { map: MapLibreMap }) {
  const colors = useTheme();
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = layer.current;
    if (!element) return;

    const updateMarkers = () => {
      element.style.opacity = String(Math.max(0, Math.min(1, (map.getZoom() - 12) * 2)));
      alerts.forEach(({ location }, index) => {
        const pin = element.children[index] as HTMLElement;
        const { x, y } = map.project(location);
        pin.style.transform = `translate3d(${x - PIN_SIZE / 2}px, ${y - PIN_SIZE - 10}px, 0)`;
      });
    };
    updateMarkers();
    map.on("move", updateMarkers);
    map.on("resize", updateMarkers);
    return () => {
      map.off("move", updateMarkers);
      map.off("resize", updateMarkers);
    };
  }, [map]);

  return (
    <div ref={layer} aria-hidden="true" className="login-map-alerts">
      {alerts.map(({ Icon, location }) => (
        <div key={String(location)} style={{ position: "absolute", top: 0, left: 0 }}>
          <View style={styles.marker}>
            <GlassSurface style={[styles.pin, { borderColor: colors.glassEdge }]}>
              <View style={[styles.tint, { backgroundColor: colors.mapAlertGlass }]} />
            </GlassSurface>
            <View style={styles.icon}>
              <Icon color={colors.accentContrast} />
            </View>
            <View style={[styles.badge, { backgroundColor: colors.error, borderColor: colors.glassEdge }]}>
              <Svg width={10} height={10} viewBox="0 0 12 12">
                <Path d="M6 2v4.4" stroke={colors.background} strokeWidth={2} strokeLinecap="round" />
                <Circle cx={6} cy={9.5} r={1} fill={colors.background} />
              </Svg>
            </View>
          </View>
        </div>
      ))}
    </div>
  );
}

const styles = StyleSheet.create({
  marker: {
    width: PIN_SIZE,
    height: PIN_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    ...StyleSheet.absoluteFill,
    zIndex: 0,
    borderWidth: 1,
    borderRadius: PIN_SIZE / 2,
    borderBottomLeftRadius: 5,
    backgroundColor: "transparent",
    overflow: "hidden",
    transform: [{ rotate: "-45deg" }],
    boxShadow: "0 5px 14px rgba(15, 56, 58, 0.25)",
  },
  tint: { flex: 1 },
  icon: {
    position: "relative",
    zIndex: 1,
    filter: "drop-shadow(0 1px 2px rgba(3, 40, 33, 0.85))",
  },
  badge: {
    position: "absolute",
    zIndex: 2,
    top: -3,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
