import { Image, StyleSheet, Text, View } from "react-native";
import { mobileTheme } from "../../lib/theme";

export function CoHorizonLogo() {
  return (
    <View style={styles.row} accessibilityLabel="CoHorizon">
      <Image source={require("../../assets/images/co-horizon-mark.png")} style={styles.mark} />
      <Text style={styles.wordmark}>CoHorizon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  mark: { width: 34, height: 34 },
  wordmark: { fontSize: 23, fontWeight: "800", letterSpacing: -1, color: mobileTheme.colors.primary },
});
