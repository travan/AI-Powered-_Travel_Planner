import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "./Ionicons";
import { CoHorizonLogo } from "./brand/CoHorizonLogo";
import { mobileTheme } from "../lib/theme";

export function BrandHeader({ showBack = false }: { showBack?: boolean }) {
  const router = useRouter();
  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
    <View style={styles.header}>
      {showBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.profile}>
          <Ionicons name="arrow-back" size={22} color={mobileTheme.colors.primary} />
        </Pressable>
      ) : <View style={styles.sideSpacer} />}
      <Pressable accessibilityRole="button" accessibilityLabel="CoHorizon, open plan" onPress={() => router.navigate("/(tabs)/plan-tab")} style={styles.brand}>
        <CoHorizonLogo />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Open profile" onPress={() => router.push("/(tabs)/profile")} style={styles.profile}>
        <Ionicons name="person-outline" size={22} color={mobileTheme.colors.primary} />
      </Pressable>
    </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: mobileTheme.colors.background },
  header: { backgroundColor: mobileTheme.colors.background, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 6 },
  sideSpacer: { width: 44, height: 44 },
  brand: { position: "absolute", left: 0, right: 0, alignItems: "center", justifyContent: "center", minHeight: 44 },
  profile: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: mobileTheme.colors.outline, backgroundColor: mobileTheme.colors.surface, alignItems: "center", justifyContent: "center" },
});
