import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { mobileTheme } from "../../lib/theme";

export default function GuidesScreen() {
  const router = useRouter();
  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>GUIDES</Text>
      <Text style={styles.title}>Travel guides</Text>
      <Text style={styles.description}>Curated destination guides are coming soon.</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => router.navigate("/(tabs)/plan-tab")}>
        <Text style={styles.buttonText}>Plan a new trip</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: mobileTheme.colors.background, padding: 24, gap: 8 },
  eyebrow: { fontSize: 12, fontWeight: "700", letterSpacing: 2, color: mobileTheme.colors.primary },
  title: { fontSize: 36, fontWeight: "800", letterSpacing: -1.5, color: mobileTheme.colors.text },
  description: { fontSize: 16, lineHeight: 24, color: mobileTheme.colors.textMuted },
  button: { marginTop: 16, alignSelf: "flex-start", borderRadius: 999, backgroundColor: mobileTheme.colors.primary, paddingHorizontal: 24, paddingVertical: 14 },
  buttonText: { color: mobileTheme.colors.onPrimary, fontSize: 14, fontWeight: "700" },
});
