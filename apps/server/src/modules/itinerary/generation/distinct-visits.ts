import type { Activity, ItineraryDay } from "@travel/types";
import * as types from "@travel/types";
import { venueIdentity } from "./planning-data.js";
const { placeKey } =
  (types as unknown as { default?: typeof types }).default ?? types;

export interface RepeatVisitContext {
  totalDays: number;
  destinationCount: number;
  /** A present entry means trusted, date-eligible alternatives were checked for this day. */
  feasibleVenueNamesByDay?: ReadonlyMap<number, readonly string[]>;
  /** Catalog source IDs for dated events. A single occurrence must not be reused. */
  datedEventSourceIds?: ReadonlySet<string>;
  /** Only source-confirmed occurrences on multiple dates may be revisited. */
  recurringEventSourceIds?: ReadonlySet<string>;
}

export type RepeatVisitViolation =
  | "REPEAT_TRIP_TOO_SHORT"
  | "REPEAT_ALTERNATIVES_UNCHECKED"
  | "REPEAT_ALTERNATIVE_AVAILABLE"
  | "REPEAT_DATED_EVENT"
  | "REPEAT_LIMIT_EXCEEDED";

export function repeatPolicyForTrip(totalDays: number, destinationCount: number) {
  return {
    eligible:
      destinationCount === 1
        ? totalDays >= 10
        : destinationCount >= 2 && totalDays > 30,
    maximumFraction: 0.3,
  };
}

const cityKey = (day: ItineraryDay) => placeKey(day.city_slug ?? day.city);
const visitKey = (day: ItineraryDay, activity: Activity) =>
  `${cityKey(day)}:${venueIdentity(activity.name)}`;
const confirmed = (activity: Activity) =>
  activity.locked ||
  activity.evidence?.source === "user" ||
  activity.price?.status === "user_confirmed" ||
  activity.price?.evidence?.source === "user";

function isDatedEventRepeat(activity: Activity, context: RepeatVisitContext) {
  const id = activity.evidence?.source_id;
  return !!id &&
    !!context.datedEventSourceIds?.has(id) &&
    !context.recurringEventSourceIds?.has(id);
}

function alternativeState(
  day: ItineraryDay,
  used: ReadonlySet<string>,
  context: RepeatVisitContext,
): "unchecked" | "available" | "exhausted" {
  const options = context.feasibleVenueNamesByDay?.get(day.day_number);
  if (!options) return "unchecked";
  return options.some((name) => !used.has(`${cityKey(day)}:${venueIdentity(name)}`))
    ? "available"
    : "exhausted";
}

/** Count repeat occurrences, including user-confirmed stops, in the final plan. */
export function assessRepeatedVisits(
  days: ItineraryDay[],
  context: RepeatVisitContext,
) {
  const seen = new Set<string>();
  const all = days.flatMap((day) =>
    day.activities
      .filter((activity) => activity.kind === "visit")
      .map((activity) => ({ day, activity, key: visitKey(day, activity) })),
  );
  const used = new Set(all.map(({ key }) => key));
  const repeats = all.filter(({ key }) => {
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
  const policy = repeatPolicyForTrip(context.totalDays, context.destinationCount);
  const maxRepeats = Math.floor(all.length * policy.maximumFraction);
  const violations: Array<{
    code: RepeatVisitViolation;
    day: ItineraryDay;
    activity: Activity;
  }> = [];
  for (const { day, activity } of repeats) {
    const code = !policy.eligible
      ? "REPEAT_TRIP_TOO_SHORT"
      : isDatedEventRepeat(activity, context)
        ? "REPEAT_DATED_EVENT"
        : alternativeState(day, used, context) === "unchecked"
          ? "REPEAT_ALTERNATIVES_UNCHECKED"
          : alternativeState(day, used, context) === "available"
            ? "REPEAT_ALTERNATIVE_AVAILABLE"
            : undefined;
    if (code) violations.push({ code, day, activity });
  }
  if (repeats.length > maxRepeats)
    for (const { day, activity } of repeats.slice(maxRepeats))
      violations.push({ code: "REPEAT_LIMIT_EXCEEDED", day, activity });
  return {
    eligible: policy.eligible,
    totalVisits: all.length,
    repeatCount: repeats.length,
    maxRepeats,
    protectedRepeatCount: repeats.filter(({ activity }) => confirmed(activity)).length,
    violations,
  };
}

/** Keep existing proposals without inventing replacement venues or moving their times. */
export function omitRepeatedVisits(
  days: ItineraryDay[],
  context?: RepeatVisitContext,
): number {
  const protectedVisits = new Set<Activity>();
  const protectedNames = new Set<string>();
  const choices = days.map(() => new Map<string, Activity>());
  const identity = visitKey;
  for (const [index, day] of days.entries()) {
    for (const activity of day.activities) {
      if (activity.kind !== "visit") continue;
      const key = identity(day, activity);
      if (confirmed(activity)) {
        protectedVisits.add(activity);
        protectedNames.add(key);
      }
      const previous = choices[index]!.get(key);
      if (
        !previous ||
        (previous.evidence?.source !== "catalog" &&
          activity.evidence?.source === "catalog")
      )
        choices[index]!.set(key, activity);
    }
  }
  // Keep the selected catalog occurrence anchored; an AI duplicate must not
  // displace its verified venue or price to another day.
  for (const day of days)
    for (const activity of day.activities) {
      if (activity.kind !== "visit" || activity.evidence?.source !== "catalog")
        continue;
      const key = identity(day, activity);
      if (!protectedNames.has(key)) {
        protectedNames.add(key);
        protectedVisits.add(activity);
      }
    }
  // Reserve one distinct proposal per day before keeping extra stops. A greedy
  // first-day-only pass can otherwise leave later full days with no sightseeing.
  const owners = new Map<string, number>();
  const assign = (day: number, visited: Set<string>): boolean => {
    for (const key of choices[day]!.keys()) {
      if (protectedNames.has(key) || visited.has(key)) continue;
      visited.add(key);
      const previous = owners.get(key);
      if (previous === undefined || assign(previous, visited)) {
        owners.set(key, day);
        return true;
      }
    }
    return false;
  };
  const fullDay = (index: number) =>
    index > 0 &&
    index < days.length - 1 &&
    !days[index]!.activities.some((activity) => activity.main_transport);
  const order = days
    .map((_, index) => index)
    .sort((a, b) => Number(fullDay(b)) - Number(fullDay(a)) || a - b);
  for (const index of order) {
    if (
      !days[index]!.activities.some((activity) => protectedVisits.has(activity))
    )
      assign(index, new Set());
  }
  const keep = new Set(protectedVisits);
  const used = new Set(protectedNames);
  for (const [key, index] of owners) {
    keep.add(choices[index]!.get(key)!);
    used.add(key);
  }
  for (const options of choices)
    for (const [key, activity] of options)
      if (!used.has(key)) {
        used.add(key);
        keep.add(activity);
      }
  if (context && repeatPolicyForTrip(context.totalDays, context.destinationCount).eligible) {
    const candidates = days.flatMap((day, index) =>
      day.activities
        .filter((activity) => activity.kind === "visit" && !keep.has(activity))
        .map((activity) => ({ day, index, activity })),
    );
    const visitCount = (index: number) =>
      days[index]!.activities.filter((activity) => keep.has(activity) && activity.kind === "visit").length;
    candidates.sort(
      (a, b) => visitCount(a.index) - visitCount(b.index) || a.index - b.index,
    );
    for (const { day, activity } of candidates) {
      const key = identity(day, activity);
      if (
        isDatedEventRepeat(activity, context) ||
        alternativeState(day, used, context) !== "exhausted" ||
        day.activities.some(
          (other) => keep.has(other) && other.kind === "visit" && identity(day, other) === key,
        )
      )
        continue;
      const before = days.map((entry) => ({
        ...entry,
        activities: entry.activities.filter((item) => keep.has(item)),
      }));
      const count = assessRepeatedVisits(before, context);
      if (count.repeatCount + 1 > Math.floor((count.totalVisits + 1) * 0.3))
        continue;
      keep.add(activity);
    }
  }
  let removed = 0;
  for (const day of days)
    day.activities = day.activities.filter((activity) => {
      if (activity.kind !== "visit" || keep.has(activity)) return true;
      removed++;
      return false;
    });
  return removed;
}
