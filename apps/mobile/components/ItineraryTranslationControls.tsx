import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { applyItineraryTranslation, type Itinerary, type ItineraryLocale, type ItineraryTranslation } from "@travel/types";
import { getAuthSession } from "../lib/auth-provider";
import { mobileApiUrl } from "../lib/api";
import { mobileTheme } from "../lib/theme";

type TranslationResponse = { source_version: string; source: Itinerary; translations: ItineraryTranslation[] };
type TranslationJob = { job_id?: string; translation?: ItineraryTranslation };

export function ItineraryTranslationControls({ itinerary, itineraryId, translationPath, onChange }: { itinerary: Itinerary; itineraryId: string; translationPath?: string; onChange: (value: Itinerary | null) => void }) {
  const path = translationPath ?? `/api/itinerary/${encodeURIComponent(itineraryId)}/translations`;
  const [items, setItems] = useState<ItineraryTranslation[]>([]);
  const [selected, setSelected] = useState<"original" | ItineraryLocale>("original");
  const [target, setTarget] = useState<ItineraryLocale | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadTranslations(locale: "original" | ItineraryLocale = selected) {
    const session = await getAuthSession();
    if (!session?.access_token) throw new Error("Sign in to load translations.");
    const response = await fetch(mobileApiUrl(path), { headers: { Authorization: `Bearer ${session.access_token}` } });
    if (!response.ok) throw new Error("Translations are unavailable.");
    const result = await response.json() as TranslationResponse;
    if (itinerary.version != null && result.source.version !== itinerary.version) {
      setItems([]);
      onChange(null);
      return;
    }
    const available = result.translations.filter((item) => !item.stale && item.source_version === result.source_version);
    setItems(available);
    const active = locale === "original" ? undefined : available.find((item) => item.target_locale === locale);
    onChange(active ? applyItineraryTranslation(itinerary, active.texts) : null);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadTranslations().catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : "Translations are unavailable."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [itineraryId, itinerary.version, path]);

  useEffect(() => {
    if (!jobId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const session = await getAuthSession();
        if (!session?.access_token) throw new Error("Sign in to check translation status.");
        const response = await fetch(mobileApiUrl(`/api/itinerary/jobs/${encodeURIComponent(jobId)}`), { headers: { Authorization: `Bearer ${session.access_token}` } });
        if (!response.ok) throw new Error("Could not check translation status.");
        const status = await response.json() as { status: string; error?: string };
        if (!active) return;
        if (status.status === "failed") throw new Error(status.error ?? "Translation failed.");
        if (status.status === "complete") {
          setJobId(null);
          setBusy(false);
          await loadTranslations(target ?? "original");
          setSelected(target ?? "original");
          setMessage("Translation ready.");
          return;
        }
        timer = setTimeout(poll, 2500);
      } catch (error) {
        if (!active) return;
        setJobId(null);
        setBusy(false);
        setMessage(error instanceof Error ? error.message : "Translation failed.");
      }
    };
    timer = setTimeout(poll, 1200);
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [jobId]);

  async function translate() {
    if (!target || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const session = await getAuthSession();
      if (!session?.access_token) throw new Error("Sign in to translate this itinerary.");
      const current = await fetch(mobileApiUrl(path), { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!current.ok) throw new Error("Could not read itinerary version.");
      const source = await current.json() as TranslationResponse;
      const response = await fetch(mobileApiUrl(path), { method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ target_locale: target, source_version: source.source_version }) });
      if (!response.ok) throw new Error("Could not start translation.");
      const result = await response.json() as TranslationJob;
      if (result.translation) {
        setItems((previous) => [result.translation!, ...previous.filter((entry) => entry.target_locale !== target)]);
        setSelected(target);
        onChange(applyItineraryTranslation(itinerary, result.translation.texts));
        setBusy(false);
      } else if (result.job_id) setJobId(result.job_id);
      else throw new Error("Translation response is incomplete.");
    } catch (error) {
      setBusy(false);
      setMessage(error instanceof Error ? error.message : "Could not translate itinerary.");
    }
  }

  const cached = selected === "original" ? undefined : items.find((item) => item.target_locale === selected);
  return <View style={styles.card}>
    <Text style={styles.heading}>Itinerary language</Text>
    <Text style={styles.muted}>Source: {itinerary.locale === "vi" ? "Tiếng Việt" : "English"}</Text>
    <View style={styles.row}>
      {(["original", "en", "vi"] as const).map((value) => <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{ selected: selected === value }} onPress={() => { setSelected(value); setTarget(value === "original" ? null : value); setMessage(""); if (value === "original") onChange(null); else { const entry = items.find((item) => item.target_locale === value); if (entry) onChange(applyItineraryTranslation(itinerary, entry.texts)); else onChange(null); } }} style={[styles.option, selected === value && styles.active]}><Text style={[styles.optionText, selected === value && styles.activeText]}>{value === "original" ? "Original" : value === "vi" ? "Tiếng Việt" : "English"}</Text></TouchableOpacity>)}
    </View>
    {loading && <ActivityIndicator color={mobileTheme.colors.primary} />}
    {!loading && selected !== "original" && !cached && <TouchableOpacity disabled={busy} onPress={() => void translate()} style={[styles.button, busy && styles.disabled]}>{busy ? <ActivityIndicator color={mobileTheme.colors.onPrimary} /> : <Text style={styles.buttonText}>Translate itinerary</Text>}</TouchableOpacity>}
    {!!message && <Text style={styles.muted}>{message}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: mobileTheme.colors.surface, borderRadius: 18, borderWidth: 1, borderColor: mobileTheme.colors.outline, padding: 16, gap: 10 },
  heading: { fontSize: 17, fontWeight: "700", color: mobileTheme.colors.text },
  muted: { fontSize: 13, color: mobileTheme.colors.textMuted },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { borderRadius: 999, borderWidth: 1, borderColor: mobileTheme.colors.outline, paddingHorizontal: 13, paddingVertical: 9 },
  active: { backgroundColor: mobileTheme.colors.primary, borderColor: mobileTheme.colors.primary },
  optionText: { fontSize: 13, color: mobileTheme.colors.text, fontWeight: "600" },
  activeText: { color: mobileTheme.colors.onPrimary },
  button: { alignSelf: "flex-start", minHeight: 40, justifyContent: "center", borderRadius: 20, backgroundColor: mobileTheme.colors.primary, paddingHorizontal: 16 },
  buttonText: { color: mobileTheme.colors.onPrimary, fontWeight: "700" },
  disabled: { opacity: 0.65 },
});
