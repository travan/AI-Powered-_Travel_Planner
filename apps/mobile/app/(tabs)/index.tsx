import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { usePopularCities } from "@travel/hooks";
import { Ionicons } from "../../components/Ionicons";
import { MOBILE_API_BASE_URL } from "../../lib/api";
import { mobileTheme } from "../../lib/theme";

const fallbackColors = [
  mobileTheme.colors.primary,
  mobileTheme.colors.tertiary,
  mobileTheme.colors.secondary,
  mobileTheme.colors.primaryContainer,
];

export default function ExploreScreen() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const { cities, loading, error, getDisplayName } = usePopularCities(MOBILE_API_BASE_URL);
  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return search ? cities.filter(city => `${getDisplayName(city)} ${city.country} ${city.slug}`.toLowerCase().includes(search)) : cities;
  }, [cities, getDisplayName, query]);

  function openPlan(city?: string) {
    router.push({ pathname: "/plan", params: city ? { initialCityQuery: city } : {} });
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>EXPLORE WITH COHORIZON</Text>
        <Text style={styles.title}>Find your next <Text style={styles.accent}>starting point.</Text></Text>
        <Text style={styles.description}>Browse AI-curated destinations, choose one that fits your mood, then adjust days, budget, travel style, and travelers in Plan.</Text>
      </View>
      <View style={styles.searchPanel}>
        <Text style={styles.panelTitle}>AI-curated destination ideas</Text>
        <Text style={styles.panelSub}>Start with a suggestion. Your final itinerary stays fully editable.</Text>
        <View style={styles.search}>
          <Ionicons name="search" size={22} color={mobileTheme.colors.primary} />
          <TextInput accessibilityLabel="Search destinations" placeholder="Search destination or country" placeholderTextColor={mobileTheme.colors.textMuted} value={query} onChangeText={setQuery} style={styles.input} />
        </View>
      </View>
      {loading ? (
        <View accessibilityLabel="Loading destinations" accessibilityLiveRegion="polite">
          {[0, 1, 2].map((item) => <View key={item} style={styles.skeletonCard} />)}
        </View>
      ) : error ? (
        <View style={styles.errorNotice}>
          <Text style={styles.errorText}>We could not load destinations right now. You can still start a custom plan.</Text>
          <Pressable onPress={() => openPlan()} accessibilityRole="button"><Text style={styles.errorLink}>Open Plan</Text></Pressable>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.notice}>
          <Text style={styles.panelTitle}>No destinations found</Text>
          <Text style={styles.panelSub}>Try another city or build a custom plan.</Text>
          <Pressable onPress={() => openPlan(query.trim() || undefined)} style={styles.button} accessibilityRole="button"><Text style={styles.buttonText}>Open Plan</Text></Pressable>
        </View>
      ) : filtered.map((city, index) => (
        <View key={city.slug} style={styles.card}>
          <View style={[styles.cover, { backgroundColor: fallbackColors[index % fallbackColors.length] }]}>
            {city.cover_image ? <Image source={{ uri: city.cover_image }} style={StyleSheet.absoluteFillObject} resizeMode="cover" /> : <Ionicons name="earth-outline" size={100} color="rgba(255,255,255,0.3)" />}
            <View pointerEvents="none" style={styles.coverShade} />
            {city.popular && <Text style={styles.pick}>AI PICK</Text>}
            <View style={styles.coverCaption}>
              <Text style={styles.city}>{getDisplayName(city)}</Text>
              <Text style={styles.country}>{city.country}</Text>
            </View>
          </View>
          <View style={styles.cardFooter}>
            <View style={styles.footerText}>
              <Text style={styles.panelTitle}>Make it yours</Text>
              <Text style={styles.panelSub}>Tune the plan before generating.</Text>
            </View>
            <Pressable onPress={() => openPlan(getDisplayName(city))} style={styles.button} accessibilityRole="button"><Text style={styles.buttonText}>Customize</Text></Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: mobileTheme.colors.background },
  content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 140, gap: 20 },
  hero: { gap: 10 },
  eyebrow: { fontSize: 12, fontWeight: "700", letterSpacing: 2.5, color: mobileTheme.colors.primary },
  title: { fontSize: 36, lineHeight: 40, letterSpacing: -1.8, fontWeight: "800", color: mobileTheme.colors.text },
  accent: { color: mobileTheme.colors.primary },
  description: { fontSize: 16, lineHeight: 25, color: mobileTheme.colors.textMuted },
  searchPanel: { backgroundColor: mobileTheme.colors.surfaceMuted, borderWidth: 1, borderColor: mobileTheme.colors.outlineSoft, borderRadius: 22, padding: 16, gap: 7 },
  panelTitle: { fontSize: 17, fontWeight: "700", color: mobileTheme.colors.text },
  panelSub: { fontSize: 13, lineHeight: 19, color: mobileTheme.colors.textMuted },
  search: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: mobileTheme.colors.background, borderWidth: 1, borderColor: mobileTheme.colors.outlineMedium, borderRadius: 999, paddingHorizontal: 14, marginTop: 7 },
  input: { flex: 1, minHeight: 48, fontSize: 14, color: mobileTheme.colors.text },
  notice: { backgroundColor: mobileTheme.colors.surface, borderWidth: 1, borderColor: mobileTheme.colors.outlineMedium, borderRadius: 16, padding: 20, gap: 10 },
  skeletonCard: { height: 280, marginTop: 20, borderRadius: 16, backgroundColor: mobileTheme.colors.surfaceHigh },
  errorNotice: { backgroundColor: mobileTheme.colors.errorContainer + "66", borderWidth: 1, borderColor: mobileTheme.colors.danger + "4D", borderRadius: 16, padding: 20, gap: 10 },
  errorText: { fontSize: 14, lineHeight: 21, color: mobileTheme.colors.danger },
  errorLink: { fontSize: 14, fontWeight: "700", color: mobileTheme.colors.danger, textDecorationLine: "underline" },
  card: { borderRadius: 16, borderWidth: 1, borderColor: mobileTheme.colors.outlineSoft, backgroundColor: mobileTheme.colors.surface, overflow: "hidden" },
  cover: { height: 192, alignItems: "center", justifyContent: "center" },
  coverShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(25,28,29,0.3)" },
  pick: { position: "absolute", top: 12, left: 12, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "#ffdbc9", color: "#763300", fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  coverCaption: { position: "absolute", bottom: 12, left: 16, right: 16 },
  city: { color: "#ffffff", fontSize: 24, fontWeight: "700", textShadowColor: "#333333", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  country: { color: "#ffffff", fontSize: 14, textShadowColor: "#333333", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  cardFooter: { flexDirection: "row", alignItems: "center", gap: 10, padding: 16 },
  footerText: { flex: 1, gap: 3 },
  button: { alignSelf: "flex-start", borderRadius: 999, backgroundColor: mobileTheme.colors.primary, paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { color: mobileTheme.colors.onPrimary, fontSize: 14, fontWeight: "700" },
});
