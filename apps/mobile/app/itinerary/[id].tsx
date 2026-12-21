import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useState, useRef } from "react";
import type { Itinerary, ItineraryOutput, PlanningJob } from "@travel/types";
import { mobileApiUrl } from "../../lib/api";
import { planningErrorMessage } from "../../lib/planning-errors";
import { getAuthSession } from "../../lib/auth-provider";
import { mobileTheme } from "../../lib/theme";
import { ItineraryActivityCard } from "../../components/ItineraryActivityCard";
import { ItinerarySupportingSections } from "../../components/ItinerarySupportingSections";
import { ItineraryFeedbackCard } from "../../components/ItineraryFeedbackCard";
import { ItineraryTranslationControls } from "../../components/ItineraryTranslationControls";
import { Share } from "react-native";

const MAX_POLL_ATTEMPTS = 900;
const POLL_INTERVAL_MS = 2000;

type FetchState = "loading" | "polling" | "done" | "error";

export default function ItineraryDetailScreen() {
  const router = useRouter();
  const { id, source } = useLocalSearchParams<{
    id: string;
    source?: "queued" | "cached";
  }>();
  const [data, setData] = useState<ItineraryOutput | null>(null);
  const [translated, setTranslated] = useState<Itinerary | null>(null);
  const [fetchState, setFetchState] = useState<FetchState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [resolvedId, setResolvedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [showAiUsage, setShowAiUsage] = useState(false);
  const pollCountRef = useRef(0);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const started = Date.now();
    pollCountRef.current = 0;
    setFetchState("loading");
    setResolvedId(null);
    setError(null);
    setSaveError(null);

    async function attempt() {
      try {
        const session = await getAuthSession();
        const headers: Record<string, string> = session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : {};
        let itineraryId = id;
        let pending = false;
        if (source === "queued") {
          const status = await fetch(
            mobileApiUrl(`/api/itinerary/jobs/${id}`),
            { headers },
          );
          if (!status.ok) throw new Error("Unable to read planning status.");
          const job = (await status.json()) as PlanningJob;
          if (job.status === "failed")
            throw new Error(
              planningErrorMessage(
                job.error_code,
                undefined,
                job.error_params,
                job.pipeline_version,
              ),
            );
          pending = job.status !== "complete";
          itineraryId = job.itinerary_id ?? id;
        }
        if (cancelled) return;
        if (pending) {
          // Still generating — poll
          pollCountRef.current += 1;
          if (
            pollCountRef.current >= MAX_POLL_ATTEMPTS ||
            Date.now() - started >= 30 * 60_000
          ) {
            setError("Still generating — check back soon.");
            setFetchState("error");
            return;
          }
          setFetchState("polling");
          pollTimerRef.current = setTimeout(
            attempt,
            Math.min(
              30_000,
              POLL_INTERVAL_MS * 2 ** Math.min(pollCountRef.current, 4),
            ),
          );
          return;
        }

        const res = await fetch(mobileApiUrl(`/api/itinerary/${itineraryId}`), {
          headers,
        });
        if (!res.ok) throw new Error(`Error ${res.status}`);

        const json = (await res.json()) as ItineraryOutput;
        if (cancelled) return;
        setData(json);
        setResolvedId(itineraryId);
        setFetchState("done");
      } catch (e: unknown) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Failed to load itinerary.");
        setFetchState("error");
      }
    }

    attempt();

    return () => {
      cancelled = true;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, [id, source]);

  async function saveToTrips() {
    if (!resolvedId || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const session = await getAuthSession();
      if (!session?.access_token) {
        router.push("/login");
        return;
      }
      const response = await fetch(
        mobileApiUrl(`/api/itinerary/${encodeURIComponent(resolvedId)}/save`),
        { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } },
      );
      if (!response.ok) throw new Error(`Could not save trip (${response.status}).`);
      const result = (await response.json()) as { trip_id?: string };
      if (!result.trip_id) throw new Error("The server did not return a trip ID.");
      router.push(`/trips/${encodeURIComponent(result.trip_id)}/workspace` as Href);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save this trip.");
    } finally {
      setSaving(false);
    }
  }

  async function shareItinerary() {
    if (!resolvedId || sharing) return;
    setSharing(true);
    setShareError(null);
    try {
      const session = await getAuthSession();
      if (!session?.access_token) {
        router.push(`/login?redirectTo=${encodeURIComponent(`/itinerary/${resolvedId}`)}`);
        return;
      }
      const response = await fetch(
        mobileApiUrl(`/api/itinerary/${encodeURIComponent(resolvedId)}/share`),
        { method: "PATCH", headers: { Authorization: `Bearer ${session.access_token}` } },
      );
      if (!response.ok) throw new Error(`Could not create share link (${response.status}).`);
      const result = (await response.json()) as { share_url?: string };
      if (!result.share_url) throw new Error("The server did not return a share link.");
      const title = data?.itineraries[0]?.title ?? "Itinerary";
      await Share.share({ title, message: `${title}\n${result.share_url}`, url: result.share_url });
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Could not share this itinerary.");
    } finally {
      setSharing(false);
    }
  }

  if (fetchState === "loading" || fetchState === "polling") {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={mobileTheme.colors.primary} />
        <Text style={styles.loadingText} testID="mobile-itinerary-loading">
          {fetchState === "polling"
            ? "Still building your itinerary…"
            : "Loading itinerary…"}
        </Text>
      </View>
    );
  }

  if (fetchState === "error" || !data) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>
          {error ?? "Unable to load itinerary."}
        </Text>
      </View>
    );
  }

  const itinerary = data.itineraries?.[0];

  if (!itinerary) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>No itinerary data available.</Text>
      </View>
    );
  }
  const displayItinerary = translated ?? itinerary;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Overview */}
      {!!resolvedId && <ItineraryTranslationControls itinerary={itinerary} itineraryId={resolvedId} onChange={setTranslated} />}
      <View style={styles.overviewCard}>
        <Text style={styles.overviewTitle} testID="mobile-itinerary-title">
          {displayItinerary.title}
        </Text>
        <Text style={styles.overviewSub}>
          {displayItinerary.num_days} days · {displayItinerary.num_travelers} travelers
        </Text>
        {(displayItinerary.total_cost > 0 || displayItinerary.budget_breakdown?.complete === false) && (
          <View style={styles.budgetCard} accessibilityLabel="Itinerary budget summary">
            <Text style={styles.budgetLabel}>
              {displayItinerary.budget_breakdown?.complete === false ? "Subtotal of priced items" : "Estimated budget"}
            </Text>
            <Text style={styles.budgetTotal}>
              {displayItinerary.total_cost === 0 && displayItinerary.budget_breakdown?.complete === false
                ? "Not estimated yet"
                : `${displayItinerary.currency} ${displayItinerary.total_cost.toLocaleString()}`}
            </Text>
          </View>
        )}
        <Text style={styles.overviewText}>{displayItinerary.overview}</Text>
        <View style={styles.dayPills} accessibilityLabel="Trip days and cities">
          {displayItinerary.days.map((day) => (
            <View key={day.day_number} style={styles.dayPill}>
              <Text style={styles.dayPillText}>Day {day.day_number} · {day.city}</Text>
            </View>
          ))}
        </View>
        {!!displayItinerary.seasonal_notes?.highlights?.length && <View style={styles.highlights}>
          <Text style={styles.highlightHeading}>Trip highlights</Text>
          {displayItinerary.seasonal_notes.highlights.map((highlight, index) => <Text key={`${index}-${highlight}`} style={styles.overviewText}>• {highlight}</Text>)}
        </View>}
        {!!displayItinerary.ai_usage?.length && <View style={styles.aiUsage}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showAiUsage }} onPress={() => setShowAiUsage(value => !value)}>
            <Text style={styles.aiUsageToggle}>{showAiUsage ? "Hide" : "Show"} AI usage details</Text>
          </TouchableOpacity>
          {showAiUsage && displayItinerary.ai_usage.map((usage, index) => <Text key={`${usage.operation}-${index}`} style={styles.aiUsageLine}>
            {usage.operation} · {usage.provider}/{usage.model}: {usage.input_tokens?.toLocaleString() ?? "unknown"} input + {usage.output_tokens?.toLocaleString() ?? "unknown"} output = {usage.total_tokens?.toLocaleString() ?? "unknown"} tokens{usage.duration_ms != null ? ` · ${(usage.duration_ms / 1000).toFixed(1)}s` : ""}
          </Text>)}
        </View>}
        {data.can_share && !!resolvedId && (
          <>
            <TouchableOpacity accessibilityRole="button" style={styles.shareButton} disabled={sharing} onPress={() => void shareItinerary()}>
              <Text style={styles.shareButtonText}>{sharing ? "Creating share link…" : "Share itinerary"}</Text>
            </TouchableOpacity>
            {shareError && <Text accessibilityRole="alert" style={styles.errorText}>{shareError}</Text>}
          </>
        )}
        <TouchableOpacity
          style={[styles.saveButton, saving && styles.disabled]}
          onPress={saveToTrips}
          disabled={saving || !resolvedId}
          accessibilityRole="button"
          testID="mobile-save-trip"
        >
          <Text style={styles.saveButtonText}>
            {saving ? "Saving…" : "Save to My trips & open workspace"}
          </Text>
        </TouchableOpacity>
        {saveError && <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text>}
      </View>

      {/* Days */}
      {displayItinerary.days.map((day) => (
        <View key={day.day_number} style={styles.daySection}>
          <View style={styles.dayHeader}>
            <View style={styles.dayBadge}>
              <Text style={styles.dayBadgeText}>{day.day_number}</Text>
            </View>
            <View>
              <Text style={styles.dayCity}>{day.title}</Text>
              {day.date && <Text style={styles.dayDate}>{day.date}</Text>}
            </View>
          </View>

          {day.activities.map((act, i) => (
            <ItineraryActivityCard key={act.id ?? `${day.day_number}-${i}`} activity={act} />
          ))}
        </View>
      ))}

      <ItinerarySupportingSections itinerary={displayItinerary} />
      {!!resolvedId && <ItineraryFeedbackCard itineraryId={resolvedId} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: mobileTheme.colors.background },
  content: { padding: 20, paddingBottom: 40, gap: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32, backgroundColor: mobileTheme.colors.background },
  loadingText: { fontSize: 14, color: mobileTheme.colors.textMuted },
  errorText: { fontSize: 14, color: mobileTheme.colors.danger, textAlign: "center" },
  overviewCard: { backgroundColor: mobileTheme.colors.surface, borderRadius: 22, padding: 20, borderWidth: 1, borderColor: mobileTheme.colors.outline, gap: 8 },
  overviewTitle: { fontSize: 26, fontWeight: "800", letterSpacing: -0.8, color: mobileTheme.colors.text },
  overviewSub: { fontSize: 14, color: mobileTheme.colors.textMuted },
  overviewText: { fontSize: 15, color: mobileTheme.colors.text, lineHeight: 23, marginTop: 4 },
  dayPills: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  dayPill: { borderRadius: 999, borderWidth: 1, borderColor: mobileTheme.colors.outline, backgroundColor: mobileTheme.colors.surfaceMuted, paddingHorizontal: 12, paddingVertical: 7 },
  dayPillText: { fontSize: 12, color: mobileTheme.colors.primary, fontWeight: "600" },
  highlights: { gap: 3, marginTop: 4 },
  highlightHeading: { fontSize: 12, fontWeight: "700", color: mobileTheme.colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5 },
  aiUsage: { gap: 8, marginTop: 4 },
  aiUsageToggle: { color: mobileTheme.colors.primary, fontSize: 14, fontWeight: "600" },
  aiUsageLine: { color: mobileTheme.colors.textMuted, fontSize: 12, lineHeight: 18 },
  saveButton: { backgroundColor: mobileTheme.colors.primary, borderRadius: 999, padding: 14, alignItems: "center", marginTop: 8 },
  disabled: { opacity: 0.6 },
  saveButtonText: { color: mobileTheme.colors.onPrimary, fontWeight: "700", fontSize: 14 },
  shareButton: { alignSelf: "flex-start", borderRadius: 999, borderWidth: 1, borderColor: mobileTheme.colors.outline, paddingHorizontal: 16, paddingVertical: 10 },
  shareButtonText: { color: mobileTheme.colors.primary, fontWeight: "700", fontSize: 14 },
  daySection: { gap: 12 },
  dayHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  dayBadge: { width: 48, height: 48, borderRadius: 24, backgroundColor: mobileTheme.colors.primary, alignItems: "center", justifyContent: "center" },
  dayBadgeText: { color: mobileTheme.colors.onPrimary, fontWeight: "800", fontSize: 18 },
  dayCity: { fontSize: 18, fontWeight: "700", color: mobileTheme.colors.text },
  dayDate: { fontSize: 13, color: mobileTheme.colors.textMuted },
  budgetCard: { backgroundColor: "#ecfdf5", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#a7f3d0", gap: 4 },
  budgetLabel: { fontSize: 13, color: "#065f46", fontWeight: "700" },
  budgetTotal: { fontSize: 24, fontWeight: "700", color: "#064e3b" },
});
