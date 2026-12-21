import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { Itinerary, PlanRevision, PlanningJob, TripRolePermissions } from "@travel/types";
import { workspaceRequest } from "../lib/trip-workspace";
import { mobileTheme } from "../lib/theme";

type Section = "Revisions" | "Host review" | "Insights" | "Audit";
type Review = { id: string; entityType: "activity" | "bill" | "expense" | "place_signal"; entityId: string; title: string; subtitle: string | null; status: string; submittedByUserId: string | null; amount: number | null; currency: string | null };
type Audit = { id: string; actorUserId: string | null; entityType: string; action: string; createdAt: string };
type Signal = { id: string; signalType: string; severity: string; title: string; detail: string };
type Place = { id: string; name: string; category: string; citySlug: string | null; qualityScore: number; lastVerifiedAt: string | null };
type Price = { id: string; mode: string; originCity: string | null; destinationCity: string | null; providerName: string | null; minPrice: number | null; medianPrice: number | null; currency: string; bestObservedAt: string | null };

function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
}
function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={styles.heading}><Text style={styles.title}>{title}</Text>{!!subtitle && <Text style={styles.muted}>{subtitle}</Text>}</View>;
}
function date(value?: string | null) {
  if (!value) return "Unknown";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString();
}
function money(amount: number | null | undefined, currency?: string | null) {
  return amount == null ? "Not estimated" : `${currency ?? "VND"} ${amount.toLocaleString()}`;
}

export default function WorkspaceReviewSections({ tripId, section, permissions }: { tripId: string; section: Section; permissions: TripRolePermissions }) {
  const base = `/api/trips/${encodeURIComponent(tripId)}`;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [logs, setLogs] = useState<Audit[]>([]);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [prices, setPrices] = useState<Price[]>([]);
  const [plan, setPlan] = useState<Itinerary | null>(null);
  const [revisions, setRevisions] = useState<PlanRevision[]>([]);
  const [scope, setScope] = useState<"day" | "meal" | "stay">("day");
  const [target, setTarget] = useState("");
  const [instruction, setInstruction] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [expandedRevision, setExpandedRevision] = useState<string | null>(null);
  const allowed = section === "Host review" ? permissions.reviewSubmissions : section === "Audit" ? permissions.viewAudit : true;

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    if (!allowed) { setLoading(false); return; }
    async function load() {
      if (section === "Host review") {
        const result = await workspaceRequest<Review[]>(`${base}/review-queue`);
        if (active) setReviews(result);
      } else if (section === "Audit") {
        const result = await workspaceRequest<Audit[]>(`${base}/audit-logs?limit=10`);
        if (active) setLogs(result);
      } else if (section === "Insights") {
        const [p, t, s] = await Promise.allSettled([
          workspaceRequest<Place[]>("/api/recommendations/places?limit=6"),
          workspaceRequest<Price[]>("/api/recommendations/transport-prices?limit=6"),
          workspaceRequest<Signal[]>(`${base}/data-quality-signals`),
        ]);
        if (active) {
          setPlaces(p.status === "fulfilled" ? p.value : []);
          setPrices(t.status === "fulfilled" ? t.value : []);
          setSignals(s.status === "fulfilled" ? s.value : []);
          if ([p,t,s].some(result => result.status === "rejected")) setError("Some insights could not be loaded. Refresh to try again.");
        }
      } else {
        const [next, history] = await Promise.all([
          workspaceRequest<Itinerary>(`${base}/planning`),
          workspaceRequest<PlanRevision[]>(`${base}/itinerary-revisions`),
        ]);
        if (active) { setPlan(next); setRevisions(history); }
      }
    }
    void load().catch(e => { if (active) setError(e instanceof Error ? e.message : "Unable to load this section."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [base, section, allowed, reload]);

  useEffect(() => {
    if (!jobId || section !== "Revisions") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    async function poll() {
      try {
        const job = await workspaceRequest<PlanningJob>(`/api/itinerary/jobs/${encodeURIComponent(jobId!)}`);
        if (!active) return;
        if (job.status === "complete" || job.status === "failed") {
          setJobId(null);
          if (job.status === "failed") setError(job.error ?? "Could not create revision.");
          else { setReload(n => n + 1); setMessage("Revision ready to review."); }
          return;
        }
        if (Date.now() - started > 30 * 60_000) { setJobId(null); setError("Still processing. Refresh later to check revisions."); return; }
        timer = setTimeout(() => void poll(), 3000);
      } catch (e) {
        if (active) { setJobId(null); setError(e instanceof Error ? e.message : "Could not check revision status."); }
      }
    }
    void poll();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [jobId, section]);

  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : "Request failed."); }
    finally { setBusy(false); }
  }
  function refresh() { setReload(n => n + 1); }
  function review(item: Review, decision: "approved" | "rejected") {
    if (!permissions.reviewSubmissions) return;
    void action(async () => {
      const queue = await workspaceRequest<Review[]>(`${base}/review-submissions`, "PATCH", { entity_type: item.entityType, entity_id: item.entityId, decision });
      setReviews(queue); setMessage(`${item.title} ${decision}.`);
    });
  }
  function revise(revisionScope: string, id?: string) {
    if (!plan || plan.version == null) return;
    void action(async () => {
      const body = revisionScope === "restore"
        ? { scope: "restore", restore_revision_id: id, expected_version: plan.version, instruction: "Restore previous version" }
        : { scope: revisionScope, target_id: id, expected_version: plan.version, instruction };
      const queued = await workspaceRequest<{ job_id: string }>(`${base}/itinerary-revisions`, "POST", body);
      setJobId(queued.job_id);
    });
  }
  function apply(revision: PlanRevision) {
    if (!permissions.reviewSubmissions || revision.base_version !== plan?.version) return;
    void action(async () => {
      await workspaceRequest(`${base}/itinerary-revisions/${encodeURIComponent(revision.id)}/apply`, "POST", { expected_version: revision.base_version });
      setMessage("Revision applied."); refresh();
    });
  }
  const targets = scope === "day" ? (plan?.days ?? []).map(d => ({ id: d.id, label: `Day ${d.day_number} · ${d.title}` }))
    : scope === "stay" ? (plan?.hotels ?? []).map(h => ({ id: h.id, label: h.name }))
    : (plan?.days ?? []).flatMap(d => d.activities.filter(a => a.kind === "meal" || a.kind === "cafe").map(a => ({ id: a.id, label: a.name })));

  if (!allowed) return <View style={styles.card}><Heading title="Restricted access" subtitle="Host and co-host only." /></View>;
  return (
    <View style={styles.section}>
      <View style={styles.row}><Heading title={section} /><Button label="Refresh" onPress={refresh} disabled={busy || loading} /></View>
      {loading && <ActivityIndicator color={mobileTheme.colors.primary} />}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.notice}>{message}</Text>}
      {!loading && section === "Host review" && <>
        <Heading title="Host review queue" subtitle="Review submitted activities, bills, expenses and place signals." />
        {!reviews.length && !error && <Text style={styles.muted}>Review queue is clear.</Text>}
        {reviews.map(item => <View key={item.id} style={styles.card}>
          <Text style={styles.tag}>{item.entityType} · {item.status}</Text><Text style={styles.name}>{item.title}</Text>
          {!!item.subtitle && <Text style={styles.muted}>{item.subtitle}</Text>}
          <Text style={styles.muted}>{item.submittedByUserId ?? "System"} · {money(item.amount, item.currency)}</Text>
          <View style={styles.row}><Button label="Approve" onPress={() => review(item, "approved")} disabled={busy} /><Button label="Reject" onPress={() => review(item, "rejected")} disabled={busy} /></View>
        </View>)}
      </>}
      {!loading && section === "Audit" && <>
        <Heading title="Audit trail" subtitle="Collaboration changes record actor, target and time." />
        <View style={styles.wrap}>{["all", ...Array.from(new Set(logs.map(l => l.entityType)))].map(type => <Button key={type} label={filter === type ? `✓ ${type}` : type} onPress={() => setFilter(type)} />)}</View>
        {!logs.filter(l => filter === "all" || l.entityType === filter).length && !error && <Text style={styles.muted}>No audit events for this filter.</Text>}
        {logs.filter(l => filter === "all" || l.entityType === filter).map(log => <View key={log.id} style={styles.card}><Text style={styles.name}>{log.action} on {log.entityType}</Text><Text style={styles.muted}>{log.actorUserId ?? "System"} · {date(log.createdAt)}</Text></View>)}
      </>}
      {!loading && section === "Insights" && <>
        <Heading title="Recommendation & data quality" subtitle="Review observed signals before relying on recommendations." />
        <Heading title="Trusted places" />
        {!places.length && !error && <Text style={styles.muted}>No place recommendations yet.</Text>}
        {places.map(p => <View key={p.id} style={styles.card}><Text style={styles.name}>{p.name}</Text><Text style={styles.muted}>{p.category} · {p.citySlug ?? "Unknown"} · Quality {p.qualityScore}</Text><Text style={styles.muted}>Verified {date(p.lastVerifiedAt)}</Text></View>)}
        <Heading title="Transport price timing" />
        {!prices.length && !error && <Text style={styles.muted}>No transport price observations yet.</Text>}
        {prices.map(p => <View key={p.id} style={styles.card}><Text style={styles.name}>{p.mode} · {p.originCity ?? "Origin"} → {p.destinationCity ?? "Destination"}</Text><Text style={styles.muted}>{p.providerName ?? "Any provider"} · Low {money(p.minPrice, p.currency)} · Median {money(p.medianPrice, p.currency)}</Text><Text style={styles.muted}>Best observed {date(p.bestObservedAt)}</Text></View>)}
        <Heading title="Data quality signals" />
        {!signals.length && !error && <Text style={styles.muted}>No open quality signals yet.</Text>}
        {signals.map(s => <View key={s.id} style={styles.card}><Text style={styles.tag}>{s.signalType} · {s.severity}</Text><Text style={styles.name}>{s.title}</Text><Text style={styles.muted}>{s.detail}</Text></View>)}
      </>}
      {!loading && section === "Revisions" && <>
        <Heading title="Itinerary revisions" subtitle="Preview changes before applying. Existing bookings are preserved." />
        {permissions.contribute && <>
          <View style={styles.wrap}>{(["day", "meal", "stay"] as const).map(s => <Button key={s} label={scope === s ? `✓ ${s}` : s} onPress={() => { setScope(s); setTarget(""); }} />)}</View>
          <Text style={styles.tag}>Choose a target</Text>
          {targets.map(t => t.id && <Button key={t.id} label={target === t.id ? `✓ ${t.label}` : t.label} onPress={() => setTarget(t.id!)} />)}
          {!targets.length && <Text style={styles.muted}>No matching items in this itinerary.</Text>}
          <TextInput multiline maxLength={2000} value={instruction} onChangeText={setInstruction} placeholder="What would you like to change?" style={styles.input} />
          <Button label={jobId ? "Creating preview…" : "Create preview"} disabled={!target || busy || !!jobId || plan?.version == null} onPress={() => revise(scope, target)} />
        </>}
        {!revisions.length && !error && <Text style={styles.muted}>No revisions yet.</Text>}
        {revisions.map(r => <View key={r.id} style={styles.card}>
          <Text style={styles.name}>{r.status === "applied" ? "Applied version" : "Preview"} · from v{r.base_version}</Text>
          <Text style={styles.muted}>Cost change · {money(r.diff.cost_delta, plan?.currency)}</Text>
          {(["added", "removed", "changed"] as const).map(kind => r.diff[kind].map((value, i) => <Text key={`${kind}-${i}`} style={styles.muted}>{kind} · {value}</Text>))}
          <Button label={expandedRevision === r.id ? "Hide schedule" : "View proposed schedule"} onPress={() => setExpandedRevision(expandedRevision === r.id ? null : r.id)} />
          {expandedRevision === r.id && r.candidate?.days?.map(day => <View key={day.id ?? day.day_number} style={styles.card}>
            <Text style={styles.name}>Day {day.day_number} · {day.title}</Text>
            {day.activities?.map((a, i) => <Text key={a.id ?? i} style={styles.muted}>{[a.time, a.name, a.duration].filter(Boolean).join(" · ")}</Text>)}
          </View>)}
          {r.candidate?.issues?.map((issue, i) => <Text key={i} style={styles.muted}>{issue.code}</Text>)}
          {permissions.reviewSubmissions && r.status === "preview" && <Button label={r.base_version !== plan?.version ? "Base version changed" : "Apply preview"} disabled={busy || r.base_version !== plan?.version} onPress={() => apply(r)} />}
          {permissions.reviewSubmissions && r.status === "applied" && <Button label="Preview restore" disabled={busy || !!jobId} onPress={() => revise("restore", r.id)} />}
        </View>)}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  heading: { flexShrink: 1, gap: 4 },
  title: { fontSize: 22, fontWeight: "800", color: mobileTheme.colors.text, letterSpacing: -0.5 },
  name: { fontSize: 17, fontWeight: "700", color: mobileTheme.colors.text },
  muted: { fontSize: 14, lineHeight: 21, color: mobileTheme.colors.textMuted },
  tag: { fontSize: 12, fontWeight: "700", color: mobileTheme.colors.primary, textTransform: "uppercase" },
  card: { padding: 16, gap: 8, borderRadius: 18, borderWidth: 1, borderColor: mobileTheme.colors.outline, backgroundColor: mobileTheme.colors.surface },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { alignSelf: "flex-start", borderRadius: 999, backgroundColor: mobileTheme.colors.primary, paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { fontSize: 13, fontWeight: "700", color: mobileTheme.colors.onPrimary },
  disabled: { opacity: 0.45 },
  input: { minHeight: 80, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.colors.outline, backgroundColor: mobileTheme.colors.surface, padding: 12, color: mobileTheme.colors.text, textAlignVertical: "top" },
  error: { color: mobileTheme.colors.danger, fontSize: 14 },
  notice: { color: mobileTheme.colors.primary, fontSize: 14, fontWeight: "600" },
});
