import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { designTokens } from "@travel/design-tokens";
import WorkspaceJourneySections from "../../../components/WorkspaceJourneySections";
import WorkspaceReviewSections from "../../../components/WorkspaceReviewSections";
import { BrandHeader } from "../../../components/BrandHeader";
import { NativeDatePicker } from "../../../components/NativeDatePicker";
import {
  calculateBalances,
  normalizeWorkspace,
  formatMoney,
  memberName,
  workspaceRequest,
  type Workspace,
  type WorkspaceResponse,
  type WorkspaceActivity,
  type WorkspaceExpense,
  type WorkspaceMember,
} from "../../../lib/trip-workspace";

type JourneySection = "Itinerary preview" | "Transport" | "Stays" | "Dining";
type ReviewSection = "Revisions" | "Host review" | "Insights" | "Audit";
type Section = "Overview" | "Members" | "Activities" | "Expenses" | JourneySection | ReviewSection;
type WorkspaceBill = {
  id: string;
  activityId: string | null;
  storageUrl: string | null;
  rawText: string | null;
  totalAmount: number | null;
  currency: string;
  merchantName: string | null;
  billIssuedAt: string | null;
  status: string;
};
type MemberDraft = Pick<WorkspaceMember, "role" | "status">;
const MEMBER_ROLES: WorkspaceMember["role"][] = ["co_host", "contributor", "viewer"];
const MEMBER_STATUSES: WorkspaceMember["status"][] = ["invited", "active", "removed"];
const ROLE_GUIDE = [
  { role: "host", label: "Host", summary: "Trip owner with protected ownership and full workspace control.", abilities: ["Manage members and invites", "Edit and approve all trip data", "View finance, review queue, and audit"] },
  { role: "co_host", label: "Co-host", summary: "Operational manager with full collaboration control, except over the host.", abilities: ["Manage non-host members and invites", "Edit and approve all trip data", "View finance, review queue, and audit"] },
  { role: "contributor", label: "Contributor", summary: "Active planner who can add trip content without management access.", abilities: ["View members and trip finances", "Add and edit own schedule, transport, bills, and expenses", "No invites, approvals, or audit access"] },
  { role: "viewer", label: "Viewer", summary: "Read-only traveler with access only to the trip essentials.", abilities: ["View overview, schedule, transport, and insights", "Respond to their own activity RSVP", "No member list, finance, editing, review, or audit"] },
] as const;
const SECTIONS: Section[] = [
  "Overview", "Itinerary preview", "Members", "Activities", "Transport", "Stays",
  "Dining", "Revisions", "Expenses", "Host review", "Insights", "Audit",
];
const SECTION_LABELS: Partial<Record<Section, string>> = {
  Members: "Members & share", Activities: "Schedule", Expenses: "Bills & split",
};

function Button({
  label,
  onPress,
  disabled,
  selected,
  secondary,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  secondary?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[secondary ? styles.tabButton : styles.button, selected && styles.selected, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, secondary && styles.tabText, selected && styles.selectedText]}>{label}</Text>
    </Pressable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  testID,
  numeric,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  testID?: string;
  numeric?: boolean;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#64748b"
        keyboardType={numeric ? "decimal-pad" : "default"}
        multiline={multiline}
        testID={testID}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

function Choice({
  label,
  checked,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled: !!disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={styles.choice}
    >
      <Text style={styles.choiceMark}>{checked ? "☑" : "☐"}</Text>
      <Text style={styles.body}>{label}</Text>
    </Pressable>
  );
}

export default function TripWorkspaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [section, setSection] = useState<Section>("Overview");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [activities, setActivities] = useState<WorkspaceActivity[]>([]);
  const [expenses, setExpenses] = useState<WorkspaceExpense[]>([]);
  const [expandedExpenseIds, setExpandedExpenseIds] = useState<Set<string>>(() => new Set());
  const [billUploads, setBillUploads] = useState<WorkspaceBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [currency, setCurrency] = useState("VND");
  const [memberDrafts, setMemberDrafts] = useState<Record<string, MemberDraft>>({});
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [activityTitle, setActivityTitle] = useState("");
  const [activityLocation, setActivityLocation] = useState("");
  const [activityCategory, setActivityCategory] = useState("activity");
  const [activityAddress, setActivityAddress] = useState("");
  const [activityCost, setActivityCost] = useState("");
  const [activityDate, setActivityDate] = useState("");
  const [activityTime, setActivityTime] = useState("");
  const [editingActivity, setEditingActivity] = useState<string | null>(null);
  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseType, setExpenseType] = useState("other");
  const [expenseDescription, setExpenseDescription] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseBillId, setExpenseBillId] = useState("");
  const [expenseActivity, setExpenseActivity] = useState<string | null>(null);
  const [splitStrategy, setSplitStrategy] = useState<"equal" | "custom">("equal");
  const [customSplits, setCustomSplits] = useState<Record<string, string>>({});
  const [billMerchant, setBillMerchant] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billStorageUrl, setBillStorageUrl] = useState("");
  const [billRawText, setBillRawText] = useState("");
  const [billActivityId, setBillActivityId] = useState("");
  const [billIssuedAt, setBillIssuedAt] = useState("");
  const [payer, setPayer] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const workspaceScrollRef = useRef<ScrollView>(null);
  const activitySectionOffsetRef = useRef(0);
  const activityFormOffsetRef = useRef(0);
  const sectionTabsRef = useRef<ScrollView>(null);
  const sectionTabOffsets = useRef<Partial<Record<Section, number>>>({});

  const base = `/api/trips/${encodeURIComponent(id ?? "")}`;

  function selectSection(nextSection: Section) {
    setSection(nextSection);
    setError("");
    setMessage("");
    const offset = sectionTabOffsets.current[nextSection];
    if (offset !== undefined) {
      sectionTabsRef.current?.scrollTo({ x: Math.max(0, offset - 12), animated: true });
    }
  }

  const refresh = useCallback(async (resetForm = false) => {
    const data = normalizeWorkspace(await workspaceRequest<WorkspaceResponse>(`${base}/workspace`));
    const [activityList, expenseList] = await Promise.all([
      workspaceRequest<WorkspaceActivity[]>(`${base}/activities`),
      data.permissions.viewFinance
        ? workspaceRequest<WorkspaceExpense[]>(`${base}/expenses`)
        : Promise.resolve([] as WorkspaceExpense[]),
    ]);
    setWorkspace(data);
    setMemberDrafts(Object.fromEntries(data.members.map((member) => [member.userId, {
      role: member.role,
      status: member.status,
    }])));
    setActivities(activityList);
    setExpenses(expenseList);
    if (resetForm) setPayer(data.membership.userId);
  }, [base]);

  useEffect(() => {
    let active = true;
    if (!id) return;
    refresh(true).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load trip.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id, refresh]);

  async function mutate(action: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function saveMember(member: WorkspaceMember) {
    const draft = memberDrafts[member.userId];
    if (!draft || member.role === "host" ||
        (draft.role === member.role && draft.status === member.status)) return;
    void mutate(() => workspaceRequest(
      `${base}/members/${encodeURIComponent(member.userId)}`,
      "PATCH",
      draft,
    ), "Member updated.");
  }

  function nameFor(userId: string) {
    const member = workspace?.members.find((entry) => entry.userId === userId);
    const memberIndex = workspace?.members.findIndex((entry) => entry.userId === userId) ?? -1;
    return memberName(member, memberIndex >= 0 ? `Traveler ${memberIndex + 1}` : "Traveler");
  }

  const activeMembers = workspace?.members.filter((member) => member.status === "active") ?? [];
  const expenseMemberIds = [...new Set([
    ...activeMembers.map((member) => member.userId),
    ...expenses.flatMap((expense) => expense.splits.map((split) => split.userId)),
  ])];

  function saveActivity() {
    if (!activityTitle.trim()) {
      setError("Enter an activity title.");
      return;
    }
    let scheduled: string | undefined;
    if (activityDate.trim()) {
      if (activityTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(activityTime)) {
        setError("Enter an activity time in HH:mm format.");
        return;
      }
      const date = new Date(`${activityDate.trim()}T${activityTime || "09:00"}:00`);
      if (Number.isNaN(date.getTime())) {
        setError("Enter a valid activity date and time.");
        return;
      }
      scheduled = date.toISOString();
    }
    if (!activityCategory.trim() || !/^[A-Z]{3}$/.test(currency.toUpperCase()) ||
        (activityCost && (!Number.isFinite(Number(activityCost)) || Number(activityCost) < 0))) {
      setError("Enter a category, valid currency and nonnegative estimated cost.");
      return;
    }
    const editing = editingActivity;
    void mutate(async () => {
      await workspaceRequest(
        `${base}/activities${editing ? `/${encodeURIComponent(editing)}` : ""}`,
        editing ? "PATCH" : "POST",
        {
          title: activityTitle.trim(),
          category: activityCategory.trim(),
          location_name: activityLocation.trim() || undefined,
          address: activityAddress.trim() || undefined,
          estimated_cost: activityCost ? Number(activityCost) : undefined,
          currency: currency.toUpperCase(),
          scheduled_at: scheduled,

        },
      );
      setActivityTitle("");
      setActivityLocation("");
      setActivityCategory("activity");
      setActivityAddress("");
      setActivityCost("");
      setActivityDate("");
      setActivityTime("");
      setEditingActivity(null);
    }, editing ? "Activity updated." : "Activity added.");
  }

  function editActivity(activity: WorkspaceActivity) {
    setEditingActivity(activity.id);
    setActivityTitle(activity.title);
    setActivityLocation(activity.locationName ?? "");
    setActivityCategory(activity.category);
    setActivityAddress(activity.address ?? "");
    setActivityCost(activity.estimatedCost == null ? "" : String(activity.estimatedCost));
    setCurrency(activity.currency || "VND");
    setActivityDate(activity.scheduledAt ? activity.scheduledAt.slice(0, 10) : "");
    setActivityTime(activity.scheduledAt ? activity.scheduledAt.slice(11, 16) : "");
    setError("");
    requestAnimationFrame(() => workspaceScrollRef.current?.scrollTo({
      y: Math.max(0, activityFormOffsetRef.current - 12),
      animated: true,
    }));
  }

  function toggleExpenseMember(userId: string) {
    setSelected((current) => current.includes(userId)
      ? current.filter((entry) => entry !== userId)
      : [...current, userId]);
  }

  function selectExpenseActivity(activity: WorkspaceActivity | null) {
    setExpenseActivity(activity?.id ?? null);
    setSelected(activity
      ? activity.participants.filter((entry) => entry.status === "joined").map((entry) => entry.userId)
      : activeMembers.map((entry) => entry.userId));
  }

  function saveExpense() {
    const amount = Number(expenseAmount);
    if (!/^[A-Z]{3}$/.test(currency.toUpperCase()) || !expenseTitle.trim() || !Number.isFinite(amount) || amount <= 0 || !selected.length || !payer) {
      setError("Enter a three-letter currency, title, positive amount, payer and at least one participant.");
      return;
    }
    const splits = selected.map((userId) => ({
      user_id: userId,
      amount: Number(customSplits[userId] ?? ""),
    }));
    const splitTotal = splits.reduce((total, split) => total + split.amount, 0);
    if (splitStrategy === "custom" && (
      splits.some((split) => !Number.isFinite(split.amount) || split.amount < 0) ||
      Math.abs(Math.round(splitTotal * 100) / 100 - Math.round(amount * 100) / 100) > 0.01
    )) {
      setError("Enter a nonnegative split for each participant. Split total must equal the expense amount.");
      return;
    }
    void mutate(async () => {
      await workspaceRequest(`${base}/expenses`, "POST", {
        expense_type: expenseType,
        title: expenseTitle.trim(),
        description: expenseDescription.trim() || undefined,
        amount,
        currency: currency.toUpperCase(),
        paid_by_user_id: payer,
        activity_id: expenseActivity ?? undefined,
        bill_upload_id: expenseBillId || undefined,
        split_strategy: splitStrategy,
        participant_user_ids: selected,
        ...(splitStrategy === "custom" ? { splits } : {}),
      });
      setExpenseTitle("");
      setExpenseType("other");
      setExpenseDescription("");
      setExpenseAmount("");
      setExpenseBillId("");
      setExpenseActivity(null);
      setSplitStrategy("equal");
      setCustomSplits({});
      setSelected([]);
    }, "Expense recorded.");
  }

  function captureBill() {
    const amount = billAmount.trim() ? Number(billAmount) : undefined;
    if (!billRawText.trim() && !billStorageUrl.trim() && amount === undefined) {
      setError("Enter bill text, a storage URL or a total amount.");
      return;
    }
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) {
      setError("Enter a nonnegative bill amount.");
      return;
    }
    let issuedAt: string | undefined;
    if (billIssuedAt.trim()) {
      const date = new Date(billIssuedAt.trim());
      if (Number.isNaN(date.getTime())) {
        setError("Enter a valid bill issue date.");
        return;
      }
      issuedAt = date.toISOString();
    }
    void mutate(async () => {
      const created = await workspaceRequest<WorkspaceBill>(`${base}/bills`, "POST", {
        activity_id: billActivityId || undefined,
        merchant_name: billMerchant.trim() || undefined,
        total_amount: amount,
        currency: currency.toUpperCase(),
        storage_url: billStorageUrl.trim() || undefined,
        raw_text: billRawText.trim() || undefined,
        bill_issued_at: issuedAt,
      });
      setBillUploads((current) => [created, ...current]);
      setExpenseBillId(created.id);
      setExpenseActivity(created.activityId);
      if (created.totalAmount != null) setExpenseAmount(String(created.totalAmount));
      if (created.merchantName) setExpenseTitle((current) => current || `${created.merchantName} payment`);
      setBillMerchant(""); setBillAmount(""); setBillStorageUrl("");
      setBillRawText(""); setBillActivityId(""); setBillIssuedAt("");
    }, "Bill captured and linked to the expense form.");
  }

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!workspace) return <View style={styles.center}><Text style={styles.error}>{error || "Trip unavailable."}</Text></View>;

  return (
    <View style={styles.screen}>
    <BrandHeader />
    <ScrollView ref={workspaceScrollRef} contentContainerStyle={styles.content} testID="mobile-trip-workspace">
      <View style={styles.hero}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}>
          <Text style={styles.backLink}>‹ Back to trips</Text>
        </Pressable>
        <Text style={styles.eyebrow}>TRIP WORKSPACE</Text>
        <Text accessibilityRole="header" style={styles.heading}>Plan together without losing the source of truth.</Text>
        <Text style={styles.muted}>Invite friends, plan activities, capture bills and settle splits.</Text>
        <View style={styles.currentTrip}>
          <Text style={styles.currentLabel}>CURRENT TRIP</Text>
          <Text style={styles.currentTitle}>{workspace.title}</Text>
          <Text style={styles.roleBadge}>{workspace.membership.role === "host" ? "Personal trip · You own it" : `Shared trip · ${workspace.membership.role}`}</Text>
          <View style={styles.stats}>
            <View style={styles.stat}><Text style={styles.currentLabel}>MEMBERS</Text><Text style={styles.currentTitle}>{workspace.members.length}</Text></View>
            <View style={styles.stat}><Text style={styles.currentLabel}>YOUR ROLE</Text><Text style={styles.currentTitle}>{workspace.membership.role.replace("_", " ")}</Text></View>
          </View>
        </View>
      </View>
      <ScrollView ref={sectionTabsRef} horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, styles.tabRow]}
        accessibilityLabel="Workspace sections">
        {SECTIONS.filter((item) => item !== "Expenses" || workspace.permissions.viewFinance)
          .filter((item) => item !== "Members" || workspace.permissions.viewMembers)
          .filter((item) => item !== "Host review" || workspace.permissions.reviewSubmissions)
          .filter((item) => item !== "Audit" || workspace.permissions.viewAudit)
          .map((item) => (
            <View key={item} onLayout={({ nativeEvent }) => { sectionTabOffsets.current[item] = nativeEvent.layout.x; }}>
              <Button label={SECTION_LABELS[item] ?? item} selected={section === item} secondary
                onPress={() => selectSection(item)}
                testID={`mobile-workspace-tab-${item.toLowerCase().replace(/ /g, "-")}`} />
            </View>
          ))}
      </ScrollView>
      {!!message && <Text accessibilityRole="alert" style={styles.success} testID="mobile-workspace-message">{message}</Text>}
      {!!error && <Text accessibilityRole="alert" style={styles.error} testID="mobile-workspace-error">{error}</Text>}

      {(section === "Itinerary preview" || section === "Transport" || section === "Stays" || section === "Dining") &&
        <WorkspaceJourneySections tripId={id} section={section} permissions={workspace.permissions}
          onOpenSchedule={() => setSection("Activities")}
          onChanged={() => { void refresh().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not refresh trip.")); }} />}
      {(section === "Revisions" || section === "Host review" || section === "Insights" || section === "Audit") &&
        <WorkspaceReviewSections tripId={id} section={section} permissions={workspace.permissions} />}
      {section === "Overview" && (
        <View style={styles.overviewSections}>
          <View style={styles.infoCard}>
            <Text style={styles.label}>PEOPLE</Text>
            <Text style={styles.infoValue}>{workspace.members.filter((member) => member.status === "active").length} active</Text>
            <Text style={styles.muted}>Host, co-hosts, contributors, and viewers are tracked per trip.</Text>
          </View>
          <View style={styles.infoCard}>
            <Text style={styles.label}>PERMISSIONS</Text>
            <Text style={styles.infoValue}>{workspace.permissions.manageMembers ? "Manage" : workspace.permissions.contribute ? "Contribute" : "View only"}</Text>
            <Text style={styles.muted}>{workspace.permissions.manageMembers ? "You can invite, assign roles, review submissions, and see audit history." : workspace.permissions.contribute ? "You can add and edit your own planning and expense data." : "You can read trip essentials and respond to your own RSVP."}</Text>
          </View>
          <View style={styles.infoCard}>
            <Text style={styles.label}>YOUR ROLE</Text>
            <Text style={styles.infoValue}>{workspace.membership.role.replace("_", " ")}</Text>
            <Text style={styles.muted}>Navigation and actions are filtered by your trip membership role.</Text>
          </View>
          <View style={styles.roleGuide}>
            <Text style={styles.subheading}>What each role can do</Text>
            <Text style={styles.muted}>Permissions are enforced by the API and reflected in the tabs and actions each traveler can access.</Text>
            {ROLE_GUIDE.map((item) => {
              const current = workspace.membership.role === item.role;
              return <View key={item.role} style={[styles.roleCard, current && styles.currentRoleCard]}>
                <View style={styles.roleHeading}>
                  <Text style={styles.roleTitle}>{item.label}</Text>
                  {current && <Text style={styles.roleCurrent}>YOUR ROLE</Text>}
                </View>
                <Text style={styles.muted}>{item.summary}</Text>
                {item.abilities.map((ability) => <Text key={ability} style={styles.body}>✓  {ability}</Text>)}
              </View>;
            })}
            {workspace.permissions.viewMembers && <Button label={workspace.permissions.manageMembers ? "Manage members" : "View members"} onPress={() => selectSection("Members")} />}
          </View>
        </View>
      )}

      {section === "Members" && (
        <View style={styles.card}>
          <Text style={styles.subheading}>Trip members</Text>
          {!workspace.permissions.manageMembers && <Text style={styles.muted}>Read-only member list</Text>}
          {workspace.members.map((member: WorkspaceMember) => {
            const draft = memberDrafts[member.userId] ?? { role: member.role, status: member.status };
            const changed = draft.role !== member.role || draft.status !== member.status;
            return (
              <View key={member.userId} style={styles.item} testID={`mobile-member-${member.userId}`}>
                <Text style={styles.subheading}>{nameFor(member.userId)}{member.userId === workspace.membership.userId ? " (You)" : ""}</Text>
                <Text style={styles.muted}>{member.role.replace("_", " ")} · {member.status}</Text>
                {workspace.permissions.manageMembers && member.role !== "host" && <>
                  <Text style={styles.label}>Role</Text>
                  <View style={styles.row}>
                    {MEMBER_ROLES.map((role) => <Button key={role} label={role.replace("_", " ")}
                      selected={draft.role === role} secondary disabled={busy}
                      onPress={() => setMemberDrafts((current) => ({
                        ...current,
                        [member.userId]: { ...draft, role },
                      }))} />)}
                  </View>
                  <Text style={styles.label}>Membership</Text>
                  <View style={styles.row}>
                    {MEMBER_STATUSES.map((status) => <Button key={status} label={status}
                      selected={draft.status === status} secondary disabled={busy}
                      onPress={() => setMemberDrafts((current) => ({
                        ...current,
                        [member.userId]: { ...draft, status },
                      }))} />)}
                  </View>
                  <Button label="Save member" disabled={busy || !changed}
                    onPress={() => saveMember(member)} testID={`mobile-save-member-${member.userId}`} />
                </>}
              </View>
            );
          })}
          {workspace.permissions.manageMembers && <>
            <Text style={styles.subheading}>Invite a friend</Text>
            <Field label="Friend email (optional)" value={inviteEmail} onChangeText={setInviteEmail} testID="mobile-invite-email" />
            <Button label="Create contributor invite" disabled={busy} testID="mobile-create-invite"
              onPress={() => void mutate(async () => {
                setInviteToken("");
                const invite = await workspaceRequest<{ token: string }>(`${base}/invites`, "POST", {
                  email: inviteEmail.trim() || undefined, role: "contributor", expiresInDays: 7,
                });
                setInviteToken(invite.token);
              }, "Invite created.")} />
            {!!inviteToken && <>
              <Text selectable style={styles.body} testID="mobile-invite-token">Invite token: {inviteToken}</Text>
              <Button label="Share invite link" testID="mobile-share-invite"
                onPress={() => void Share.share({
                  message: `Join my trip in Travel Planner: travelplanner://trip-join?token=${encodeURIComponent(inviteToken)}`,
                })} />
            </>}
          </>}
        </View>
      )}

      {section === "Activities" && (
        <View
          style={styles.card}
          onLayout={(event) => {
            activitySectionOffsetRef.current = event.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.subheading}>Activities</Text>
          {activities.map((activity) => (
            <View key={activity.id} style={styles.item}>
              <Text style={styles.subheading}>{activity.title}</Text>
              <Text style={styles.eyebrow}>{activity.category.toUpperCase()}</Text>
              {!!activity.locationName && <Text style={styles.body}>{activity.locationName}</Text>}
              {!!activity.address && <Text style={styles.muted}>{activity.address}</Text>}
              {activity.estimatedCost != null && <Text style={styles.muted}>Estimated · {formatMoney(activity.estimatedCost, activity.currency)}</Text>}
              {!!activity.scheduledAt && <Text style={styles.body}>{activity.scheduledAt}</Text>}
              <Text style={styles.muted}>Status · {activity.status.replace("_", " ")}</Text>
              {workspace.permissions.contribute && <>
                {(workspace.permissions.manageMembers || activity.createdByUserId === workspace.membership.userId) &&
                  <Button label="Edit activity" onPress={() => editActivity(activity)} disabled={busy} />}
                {workspace.permissions.reviewSubmissions && (
                  <View style={styles.row}>
                    {(["approved", "rejected", "scheduled", "done", "cancelled"] as const)
                      .filter((status) => status !== activity.status)
                      .map((status) => <Button key={status} label={`Mark ${status}`} secondary disabled={busy}
                        onPress={() => void mutate(() => workspaceRequest(
                          `${base}/activities/${encodeURIComponent(activity.id)}`, "PATCH", { status },
                        ), "Activity updated.")} />)}
                  </View>
                )}
                <Text style={styles.label}>Participants</Text>
                {activeMembers.map((member) => {
                  const joined = activity.participants.some((p) => p.userId === member.userId && p.status === "joined");
                  const canChange = workspace.permissions.manageMembers || member.userId === workspace.membership.userId;
                  return <Choice key={member.userId} label={nameFor(member.userId)} checked={joined}
                    disabled={busy || !canChange} testID={`mobile-activity-participant-${activity.id}-${member.userId}`}
                    onPress={() => void mutate(() => workspaceRequest(
                      `${base}/activities/${encodeURIComponent(activity.id)}/participants/${encodeURIComponent(member.userId)}`,
                      "PATCH", { status: joined ? "declined" : "joined" },
                    ), "Participation updated.")} />;
                })}
              </>}
            </View>
          ))}
          {workspace.permissions.contribute && <>
            <View
              style={styles.activityForm}
              onLayout={(event) => {
                // Sum the parent-relative offsets to target this form in the ScrollView content.
                activityFormOffsetRef.current = activitySectionOffsetRef.current + event.nativeEvent.layout.y;
              }}
            >
            <Text style={styles.subheading}>{editingActivity ? "Edit activity" : "Add activity"}</Text>
            <Field label="Activity title" value={activityTitle} onChangeText={setActivityTitle} testID="mobile-activity-title" />
            <Field label="Category" value={activityCategory} onChangeText={setActivityCategory} />
            <Field label="Location" value={activityLocation} onChangeText={setActivityLocation} />
            <Field label="Address" value={activityAddress} onChangeText={setActivityAddress} />
            <Field label="Estimated cost" value={activityCost} onChangeText={setActivityCost} numeric />
            <Field label="Currency" value={currency} onChangeText={setCurrency} />
            <NativeDatePicker label="Date" value={activityDate} onChange={setActivityDate} testID="mobile-activity-date" />
            <Field label="Time" value={activityTime} onChangeText={setActivityTime} placeholder="HH:mm (24-hour)" testID="mobile-activity-time" />
            <Button label={editingActivity ? "Save activity" : "Add activity"} onPress={saveActivity} disabled={busy} testID="mobile-save-activity" />
            {!!editingActivity && <Button label="Cancel edit" onPress={() => {
              setEditingActivity(null); setActivityTitle(""); setActivityLocation(""); setActivityDate(""); setActivityTime("");
              setActivityCategory("activity"); setActivityAddress(""); setActivityCost("");
            }} />}
            </View>
          </>}
        </View>
      )}

      {section === "Expenses" && (
        <View style={styles.card}>
          <Text style={styles.subheading}>Expense breakdown</Text>
          {!!expenses.length && (
            <>
            <Text style={styles.muted} accessibilityRole="text">
              {expenseMemberIds.length > 1
                ? "Swipe horizontally to compare each traveler’s share and the total."
                : "Swipe horizontally to see the traveler’s share and the total."}
            </Text>
            <ScrollView
              horizontal
              accessibilityLabel="Expense split table"
              accessibilityHint="Swipe horizontally to see every traveler and the total."
              testID="mobile-expense-table"
            >
              <View>
                <View style={styles.tableRow}>
                  <Text style={styles.tableHeading}>Expense</Text>
                  {expenseMemberIds.map((userId) => (
                    <Text key={userId} style={styles.tableHeading}>{nameFor(userId)}</Text>
                  ))}
                  <Text style={styles.tableHeading}>Total</Text>
                </View>
                {expenses.map((expense) => (
                  <View key={expense.id} style={styles.tableRow}>
                    <Text style={styles.tableCell}>{expense.title}</Text>
                    {expenseMemberIds.map((userId) => (
                      <Text key={userId} style={styles.tableCell}>
                        {formatMoney(expense.splits.find((split) => split.userId === userId)?.amount ?? 0, expense.currency)}
                      </Text>
                    ))}
                    <Text style={styles.tableCell}>{formatMoney(expense.amount, expense.currency)}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>
            </>
          )}
          {expenses.map((expense) => (
            <View key={expense.id} style={styles.item} testID="mobile-expense-row">
              <Text style={styles.subheading}>{expense.title}</Text>
              <Text style={styles.body}>{formatMoney(expense.amount, expense.currency)} · Paid by {nameFor(expense.paidByUserId)}</Text>
              {workspace.permissions.reviewSubmissions && (
                <View style={styles.row}>
                  {(["pending_review", "approved", "rejected", "void"] as const).filter((status) => status !== expense.status).map((status) => (
                    <Button key={status} label={`Mark ${status}`} disabled={busy} secondary
                      onPress={() => void mutate(() => workspaceRequest(
                        `${base}/expenses/${encodeURIComponent(expense.id)}`, "PATCH", { status },
                      ), "Expense updated.")} />
                  ))}
                </View>
              )}
              <Button
                label={expandedExpenseIds.has(expense.id) ? "Hide split details" : "View split details"}
                secondary
                testID={`mobile-expense-splits-toggle-${expense.id}`}
                onPress={() => setExpandedExpenseIds((current) => {
                  const next = new Set(current);
                  if (next.has(expense.id)) next.delete(expense.id);
                  else next.add(expense.id);
                  return next;
                })}
              />
              {expandedExpenseIds.has(expense.id) && expense.splits.map((split) => (
                <View key={split.id} style={styles.splitItem}>
                  <Text style={styles.body}>{nameFor(split.userId)} · {formatMoney(split.amount, expense.currency)} · {split.status}</Text>
                  {(workspace.permissions.manageMembers || split.userId === workspace.membership.userId) && (
                    <View style={styles.row}>
                      {(["owed", "settled", "waived"] as const).filter((status) => status !== split.status).map((status) => (
                        <Button key={status} label={`Mark ${status}`} disabled={busy} secondary
                          onPress={() => void mutate(() => workspaceRequest(
                            `${base}/expenses/${encodeURIComponent(expense.id)}/splits/${encodeURIComponent(split.id)}`,
                            "PATCH", { status },
                          ), "Split updated.")} />
                      ))}
                    </View>
                  )}
                </View>
              ))}
            </View>
          ))}
          <Text style={styles.subheading}>Net balances</Text>
          <Text style={styles.body}>Positive amounts are owed to the member. Pending expenses are included.</Text>
          {Array.from(calculateBalances(expenses).entries()).map(([code, balances]) => (
            <View key={code} style={styles.item} testID="mobile-balance-table">
              <Text style={styles.label}>{code}</Text>
              {Array.from(balances.entries()).map(([userId, amount]) => (
                <View key={userId} style={styles.balanceRow}>
                  <Text style={styles.body}>{nameFor(userId)}</Text>
                  <Text style={styles.body}>{formatMoney(Math.round(amount * 100) / 100, code)}</Text>
                </View>
              ))}
            </View>
          ))}
          {workspace.permissions.contribute && <>
            <Text style={styles.subheading}>Capture bill</Text>
            <Text style={styles.muted}>Paste bill text or a storage URL, or enter the amount manually.</Text>
            <Field label="Merchant" value={billMerchant} onChangeText={setBillMerchant} />
            <Field label="Bill total" value={billAmount} onChangeText={setBillAmount} numeric />
            <Field label="Bill image/storage URL" value={billStorageUrl} onChangeText={setBillStorageUrl} />
            <Field label="OCR or copied bill text" value={billRawText} onChangeText={setBillRawText} multiline />
            <Field label="Bill issue date and time" value={billIssuedAt} onChangeText={setBillIssuedAt} placeholder="YYYY-MM-DDTHH:mm" />
            <Text style={styles.label}>Linked activity (optional)</Text>
            <View style={styles.row}>
              <Button label="No activity" selected={!billActivityId} secondary onPress={() => setBillActivityId("")} />
              {activities.map((activity) => <Button key={activity.id} label={activity.title}
                selected={billActivityId === activity.id} secondary onPress={() => setBillActivityId(activity.id)} />)}
            </View>
            <Button label="Capture bill" onPress={captureBill} disabled={busy} testID="mobile-capture-bill" />
            {!!expenseBillId && <Text style={styles.muted}>Linked bill: {expenseBillId}</Text>}
            {billUploads.map((bill) => <View key={bill.id} style={styles.item}>
              <Text style={styles.label}>{bill.merchantName || "Bill upload"}</Text>
              <Text style={styles.muted}>{bill.status} · {bill.totalAmount == null ? "Amount not entered" : formatMoney(bill.totalAmount, bill.currency)}</Text>
              <Button label={expenseBillId === bill.id ? "Linked to expense" : "Link to expense"}
                selected={expenseBillId === bill.id} secondary onPress={() => {
                  setExpenseBillId(bill.id);
                  setExpenseActivity(bill.activityId);
                  if (bill.totalAmount != null) setExpenseAmount(String(bill.totalAmount));
                  if (bill.merchantName) setExpenseTitle((current) => current || `${bill.merchantName} payment`);
                }} />
            </View>)}
            <Text style={styles.subheading}>Add expense</Text>
            <Field label="Expense title" value={expenseTitle} onChangeText={setExpenseTitle} testID="mobile-expense-title" />
            <Text style={styles.label}>Expense category</Text>
            <View style={styles.row}>
              {(["food", "accommodation", "transport", "activity", "shopping", "other"] as const).map((type) => (
                <Button key={type} label={type} selected={expenseType === type} secondary onPress={() => setExpenseType(type)} />
              ))}
            </View>
            <Field label="Description" value={expenseDescription} onChangeText={setExpenseDescription} multiline />
            <Field label="Currency" value={currency} onChangeText={setCurrency} />
            <Field label={`Amount (${currency})`} value={expenseAmount} onChangeText={setExpenseAmount} numeric testID="mobile-expense-amount" />
            <Text style={styles.label}>Activity (optional)</Text>
            <View style={styles.row}>
              <Button label="No activity" selected={!expenseActivity} secondary onPress={() => selectExpenseActivity(null)} />
              {activities.map((activity) => <Button key={activity.id} label={activity.title}
                selected={expenseActivity === activity.id} secondary onPress={() => selectExpenseActivity(activity)} />)}
            </View>
            <Text style={styles.label}>Paid by</Text>
            <View style={styles.row}>
              {activeMembers.map((member) => <Button key={member.userId} label={nameFor(member.userId)}
                selected={payer === member.userId} secondary onPress={() => setPayer(member.userId)} />)}
            </View>
            <Text style={styles.label}>Split strategy</Text>
            <View style={styles.row}>
              <Button label="Equal split" selected={splitStrategy === "equal"} secondary onPress={() => setSplitStrategy("equal")} />
              <Button label="Custom split" selected={splitStrategy === "custom"} secondary onPress={() => setSplitStrategy("custom")} />
            </View>
            <Text style={styles.label}>Participants</Text>
            {activeMembers.map((member) => <Choice key={member.userId} label={nameFor(member.userId)}
              checked={selected.includes(member.userId)} onPress={() => toggleExpenseMember(member.userId)}
              testID={`mobile-expense-participant-${member.userId}`} />)}
            {splitStrategy === "equal" && selected.length > 0 && Number.isFinite(Number(expenseAmount)) && Number(expenseAmount) > 0 && (
              <Text style={styles.muted}>
                Equal split preview: {formatMoney(Number(expenseAmount) / selected.length, currency)} per traveler
              </Text>
            )}
            {splitStrategy === "custom" && <View style={styles.item} testID="mobile-custom-splits">
              <Text style={styles.label}>Custom split amounts</Text>
              {selected.map((userId) => <Field key={userId} label={nameFor(userId)}
                value={customSplits[userId] ?? ""} numeric testID={`mobile-custom-split-${userId}`}
                onChangeText={(value) => setCustomSplits((current) => ({ ...current, [userId]: value }))} />)}
              <Text style={styles.muted}>
                Split total: {formatMoney(selected.reduce((sum, userId) => sum + (Number(customSplits[userId]) || 0), 0), currency)}
                {" · "}Expense: {formatMoney(Number(expenseAmount) || 0, currency)}
              </Text>
            </View>}
            <Button label="Record expense" onPress={saveExpense} disabled={busy} testID="mobile-save-expense" />
          </>}
        </View>
      )}
    </ScrollView>
    </View>
  );
}

const colors = designTokens.colors;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 16, paddingBottom: 48, gap: 16, maxWidth: 760, width: "100%", alignSelf: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: colors.surface },
  hero: { backgroundColor: colors.surfaceContainerLowest, borderRadius: 28, padding: 20, gap: 12, shadowColor: colors.primary, shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  backLink: { color: colors.primary, fontSize: 14, fontWeight: "700" },
  currentTrip: { backgroundColor: colors.primary, borderRadius: 22, padding: 16, gap: 8 },
  currentLabel: { color: colors.onPrimary, fontSize: 11, fontWeight: "700", letterSpacing: 1.2 },
  currentTitle: { color: colors.onPrimary, fontSize: 19, fontWeight: "700" },
  roleBadge: { alignSelf: "flex-start", backgroundColor: colors.primaryFixed, color: colors.onPrimaryFixedVariant, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontSize: 12, fontWeight: "700" },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, backgroundColor: colors.primaryContainer, borderRadius: 14, padding: 10, gap: 4 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.5, color: colors.primary },
  heading: { fontSize: 28, fontWeight: "800", color: colors.onSurface },
  subheading: { fontSize: 19, fontWeight: "700", color: colors.onSurface },
  label: { fontSize: 14, fontWeight: "700", color: colors.onSurface },
  body: { fontSize: 15, color: colors.onSurface, flexShrink: 1, lineHeight: 22 },
  muted: { fontSize: 14, color: colors.onSurfaceVariant, lineHeight: 20 },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.outlineVariant, borderWidth: 1, borderRadius: 22, padding: 16, gap: 14 },
  activityForm: { gap: 12 },
  overviewSections: { gap: 14 },
  infoCard: { backgroundColor: colors.surfaceContainerLowest, borderRadius: 22, borderWidth: 1, borderColor: colors.outlineVariant, padding: 18, gap: 8 },
  infoValue: { fontSize: 24, fontWeight: "900", color: colors.onSurface },
  roleGuide: { backgroundColor: colors.surfaceContainerLowest, borderRadius: 22, borderWidth: 1, borderColor: colors.outlineVariant, padding: 20, gap: 12 },
  roleCard: { backgroundColor: colors.surfaceContainerLow, borderRadius: 18, borderWidth: 1, borderColor: colors.outlineVariant, padding: 16, gap: 8 },
  currentRoleCard: { backgroundColor: colors.primaryContainer, borderColor: colors.primary },
  roleHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  roleTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "900" },
  roleCurrent: { color: colors.onPrimary, backgroundColor: colors.primary, borderRadius: 999, overflow: "hidden", paddingHorizontal: 10, paddingVertical: 5, fontSize: 10, fontWeight: "900", letterSpacing: 0.6 },
  item: { borderWidth: 1, borderColor: colors.outlineVariant, borderRadius: 14, padding: 12, gap: 8 },
  splitItem: { backgroundColor: colors.surfaceContainerLow, borderRadius: 14, padding: 10, gap: 6 },
  field: { gap: 6 },
  input: { minHeight: 48, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, color: colors.onSurface, backgroundColor: colors.surfaceContainerHigh },
  multiline: { minHeight: 72, textAlignVertical: "top" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tabRow: { flexWrap: "nowrap", paddingHorizontal: 4 },
  button: { backgroundColor: colors.primary, borderRadius: 999, minHeight: 44, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  buttonText: { fontWeight: "700", color: colors.onPrimary, fontSize: 14 },
  tabButton: { backgroundColor: colors.surfaceContainerHigh, borderRadius: 999, minHeight: 40, paddingVertical: 8, paddingHorizontal: 13, justifyContent: "center" },
  tabText: { color: colors.onSurfaceVariant },
  selected: { backgroundColor: colors.primary },
  selectedText: { color: colors.onPrimary },
  disabled: { opacity: 0.5 },
  choice: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40 },
  choiceMark: { color: colors.primary, fontSize: 21 },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderColor: colors.outlineVariant },
  tableHeading: { width: 132, padding: 8, fontWeight: "700", color: colors.primary, backgroundColor: colors.surfaceContainerLow },
  tableCell: { width: 132, padding: 8, color: colors.onSurfaceVariant },
  success: { color: colors.tertiary },
  error: { color: colors.error },
});
