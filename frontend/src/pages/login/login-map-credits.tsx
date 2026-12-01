import { Link } from "expo-router";
import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export function LoginMapCredits({ bottom, centered }: { bottom: number; centered: boolean }) {
  const colors = useTheme();
  return (
    <View style={[styles.credits, { bottom }, centered && styles.centered]}>
      <ThemedText style={[styles.text, { color: colors.ink, textShadowColor: colors.canvas }]}>
        <Link href="https://openfreemap.org/" target="_blank" style={styles.link}>OpenFreeMap</Link>
        {" · © "}
        <Link href="https://openmaptiles.org/" target="_blank" style={styles.link}>OpenMapTiles</Link>
        {" · "}
        <Link href="https://www.openstreetmap.org/copyright" target="_blank" style={styles.link}>Datos de OpenStreetMap</Link>
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  credits: { position: "absolute", right: Spacing.two, alignItems: "flex-end", zIndex: 2 },
  centered: { left: Spacing.two, alignItems: "center" },
  text: {
    fontSize: 10, lineHeight: 14, textAlign: "center",
    textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
  },
  link: { textDecorationLine: "underline" },
});
