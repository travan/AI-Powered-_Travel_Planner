import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback, useState } from "react";
import type { TripSummary } from "@travel/types";
import { Ionicons } from "../../components/Ionicons";
import { getAuthSession, isAuthConfigured, AUTH_CONFIG_ERROR } from "../../lib/auth-provider";
import { mobileApiUrl } from "../../lib/api";
import { mobileTheme } from "../../lib/theme";

export default function SavedScreen() {
  const router = useRouter();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    async function loadTrips() {
      setLoading(true);
      setError(null);
      setTrips([]);
      setSignedIn(false);
      try {
        if (!isAuthConfigured) {
          setError(AUTH_CONFIG_ERROR);
          return;
        }
        const session = await getAuthSession();
        if (!active || !session?.access_token) return;
        setSignedIn(true);
        const response = await fetch(mobileApiUrl("/api/trips"), {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!response.ok) throw new Error(`Could not load your trips (${response.status}).`);
        const result = (await response.json()) as TripSummary[];
        if (!Array.isArray(result)) throw new Error("Invalid trip list.");
        if (active) setTrips(result);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load your trips.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadTrips();
    return () => { active = false; };
  }, [refresh]));

  if (loading) {
    return (
      <View style={styles.screen}>
        <TripsHeading onPlan={() => router.push("/plan")} />
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={mobileTheme.colors.primaryStrong} />
        </View>
      </View>
    );
  }

  if (error || trips.length === 0) {
    return (
      <View style={styles.screen}>
        <TripsHeading onPlan={() => router.push("/plan")} />
        <View style={styles.empty}>
        <Ionicons name="bookmark-outline" size={56} color="#c9d3de" />
        <Text style={styles.emptyTitle} testID="mobile-saved-state">
          {error ? "Trips unavailable" : signedIn ? "No trips yet" : "Sign in to see your trips"}
        </Text>
        <Text style={styles.emptySub}>
          {error ?? (signedIn ? "Plan your first trip to see it here." : "Your saved trips appear here after signing in.")}
        </Text>
        <TouchableOpacity
          style={styles.cta}
          onPress={() => error ? setRefresh(value => value + 1) : router.push(signedIn ? "/plan" : "/login")}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>{error ? "Try again" : signedIn ? "Plan a trip" : "Sign in"}</Text>
        </TouchableOpacity>
        {signedIn && !error && (
          <TouchableOpacity onPress={() => router.push("/trip-join" as Href)} accessibilityRole="button" testID="mobile-join-trip">
            <Text style={styles.cardLink}>Join trip</Text>
          </TouchableOpacity>
        )}
        </View>
      </View>
    );
  }

  return (
    <FlatList
      data={trips}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      testID="mobile-saved-trip-list"
      onRefresh={() => setRefresh(value => value + 1)}
      refreshing={loading}
      ListHeaderComponent={
        <View style={styles.header}>
          <TripsHeading onPlan={() => router.push("/plan")} />
          <TouchableOpacity onPress={() => router.push("/trip-join" as Href)} accessibilityRole="button" testID="mobile-join-trip">
            <Text style={styles.cardLink}>Join trip</Text>
          </TouchableOpacity>
        </View>
      }
      renderItem={({ item }) => (
        <TouchableOpacity
          style={styles.card}
          onPress={() => router.push(`/trips/${encodeURIComponent(item.id)}/workspace` as Href)}
          activeOpacity={0.85}
          accessibilityRole="button"
          testID={`mobile-saved-trip-${item.id}`}
        >
          <Text style={styles.eyebrow}>{item.role}</Text>
          <Text style={styles.cardTitle}>{item.title}</Text>
          <Text style={styles.cardSub}>{item.start_date ?? "Flexible"} – {item.end_date ?? "TBD"}</Text>
          <View style={styles.badges}>
            <Text style={styles.badge}>{item.visibility === "private" ? "Personal trip" : "Shared trip"}</Text>
            <Text style={styles.badgeMuted}>{item.status}</Text>
          </View>
          <View style={styles.metrics}>
            <Metric value={String(item.activity_count)} label="Activities" />
            <Metric value={`${item.checklist_done}/${item.checklist_total}`} label="Tasks" />
            <Metric value={item.expense_total.toLocaleString()} label={item.currency} />
          </View>
          <Text style={styles.cardLink}>Open workspace →</Text>
        </TouchableOpacity>
      )}
    />
  );
}

function TripsHeading({ onPlan }: { onPlan: () => void }) {
  return (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>MY TRIPS</Text>
      <Text style={styles.title}>Your trips</Text>
      <Text style={styles.description}>Your saved trips, planning progress, and shared travel workspaces in one place.</Text>
      <TouchableOpacity style={styles.cta} onPress={onPlan} accessibilityRole="button">
        <Text style={styles.ctaText}>Plan a new trip</Text>
      </TouchableOpacity>
    </View>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20, gap: 20, backgroundColor: mobileTheme.colors.background },
  header: { gap: 8, marginBottom: 12 },
  eyebrow: { fontSize: 12, fontWeight: "700", letterSpacing: 2, textTransform: "uppercase", color: mobileTheme.colors.primary },
  title: { fontSize: 36, fontWeight: "800", letterSpacing: -1.5, color: mobileTheme.colors.text },
  description: { fontSize: 14, lineHeight: 21, color: mobileTheme.colors.textMuted },
  list: { padding: 20, paddingBottom: 140, gap: 16, backgroundColor: mobileTheme.colors.background },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 12, backgroundColor: mobileTheme.colors.background },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "600", color: mobileTheme.colors.text },
  emptySub: { fontSize: 14, color: mobileTheme.colors.textMuted, textAlign: "center" },
  cta: { marginTop: 8, backgroundColor: mobileTheme.colors.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999, alignSelf: "flex-start" },
  ctaText: { color: mobileTheme.colors.onPrimary, fontSize: 15, fontWeight: "600" },
  card: {
    backgroundColor: mobileTheme.colors.surface,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: mobileTheme.colors.outline,
    gap: 8,
  },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  badge: { backgroundColor: "#cde5ff", color: "#004b74", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontSize: 11, fontWeight: "700" },
  badgeMuted: { backgroundColor: mobileTheme.colors.surfaceMuted, color: mobileTheme.colors.textMuted, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontSize: 11, fontWeight: "700" },
  metrics: { flexDirection: "row", gap: 8, marginTop: 8 },
  metric: { flex: 1, backgroundColor: mobileTheme.colors.surfaceMuted, borderRadius: 12, alignItems: "center", padding: 10 },
  metricValue: { fontSize: 16, fontWeight: "700", color: mobileTheme.colors.text },
  metricLabel: { fontSize: 10, fontWeight: "700", color: mobileTheme.colors.textMuted, textTransform: "uppercase" },
  cardTitle: { fontSize: 21, fontWeight: "700", color: mobileTheme.colors.text },
  cardSub: { fontSize: 13, color: mobileTheme.colors.textMuted },
  cardDate: { fontSize: 12, color: mobileTheme.colors.textMuted },
  cardLink: { fontSize: 14, fontWeight: "600", color: mobileTheme.colors.primaryStrong, marginTop: 4 },
});
