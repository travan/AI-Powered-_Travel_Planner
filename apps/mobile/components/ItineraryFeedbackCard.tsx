import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { getAuthSession } from "../lib/auth-provider";
import { mobileApiUrl } from "../lib/api";
import { mobileTheme } from "../lib/theme";

export function ItineraryFeedbackCard({ itineraryId, tripId }: { itineraryId?: string; tripId?: string }) {
  const [rating, setRating] = useState(5);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const session = await getAuthSession();
      if (!session?.access_token) throw new Error("Sign in to send feedback.");
      const path = tripId ? `/api/trips/${encodeURIComponent(tripId)}/learning-feedback` : `/api/itinerary/${encodeURIComponent(itineraryId ?? "")}/feedback`;
      const response = await fetch(mobileApiUrl(path), {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ rating, note }),
      });
      if (!response.ok) throw new Error(response.status === 403 ? "Only the plan owner can review it." : "Could not submit feedback. Please try again.");
      setMessage("Feedback received.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not submit feedback.");
    } finally {
      setBusy(false);
    }
  }
  return <View style={styles.card}>
    <Text style={styles.heading}>Itinerary feedback</Text>
    <Text style={styles.muted}>Your rating and note will be shared with the team to improve itineraries.</Text>
    <View style={styles.ratings}>{[1, 2, 3, 4, 5].map((value) => <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{ selected: value === rating }} onPress={() => setRating(value)} style={[styles.rating, value === rating && styles.ratingActive]}><Text style={[styles.ratingText, value === rating && styles.ratingTextActive]}>{value}</Text></TouchableOpacity>)}</View>
    <TextInput accessibilityLabel="What should improve next time" multiline maxLength={2000} value={note} onChangeText={setNote} placeholder="For example: more local food, less travel time…" placeholderTextColor={mobileTheme.colors.textMuted} style={styles.input} />
    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void submit()} style={[styles.button, busy && styles.disabled]}>{busy ? <ActivityIndicator color={mobileTheme.colors.onPrimary} /> : <Text style={styles.buttonText}>Send feedback</Text>}</TouchableOpacity>
    {!!message && <Text accessibilityRole="alert" style={styles.muted}>{message}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: mobileTheme.colors.surface, borderRadius: 18, borderWidth: 1, borderColor: mobileTheme.colors.outline, padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: "800", color: mobileTheme.colors.text },
  muted: { fontSize: 13, lineHeight: 19, color: mobileTheme.colors.textMuted },
  ratings: { flexDirection: "row", gap: 8 },
  rating: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: mobileTheme.colors.outline, alignItems: "center", justifyContent: "center" },
  ratingActive: { backgroundColor: mobileTheme.colors.primary, borderColor: mobileTheme.colors.primary },
  ratingText: { fontSize: 15, fontWeight: "700", color: mobileTheme.colors.text },
  ratingTextActive: { color: mobileTheme.colors.onPrimary },
  input: { minHeight: 100, padding: 12, borderRadius: 12, backgroundColor: mobileTheme.colors.surfaceMuted, color: mobileTheme.colors.text, textAlignVertical: "top" },
  button: { minHeight: 44, borderRadius: 22, backgroundColor: mobileTheme.colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  buttonText: { color: mobileTheme.colors.onPrimary, fontWeight: "700" },
  disabled: { opacity: 0.6 },
});
