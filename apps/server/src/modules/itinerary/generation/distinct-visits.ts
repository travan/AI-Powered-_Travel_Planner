import type { Activity, ItineraryDay } from "@travel/types";
import * as types from "@travel/types";
import { venueIdentity } from "./planning-data.js";
const { placeKey } =
  (types as unknown as { default?: typeof types }).default ?? types;

/** Keep existing proposals without inventing replacement venues or moving their times. */
export function omitRepeatedVisits(days: ItineraryDay[]): number {
  const protectedVisits = new Set<Activity>();
  const protectedNames = new Set<string>();
  const choices = days.map(() => new Map<string, Activity>());
  const identity = (day: ItineraryDay, activity: Activity) =>
    `${placeKey(day.city_slug ?? day.city)}:${venueIdentity(activity.name)}`;
  for (const [index, day] of days.entries()) {
    for (const activity of day.activities) {
      if (activity.kind !== "visit") continue;
      const key = identity(day, activity);
      if (
        activity.locked ||
        activity.evidence?.source === "user" ||
        activity.price?.status === "user_confirmed" ||
        activity.price?.evidence?.source === "user"
      ) {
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
  let removed = 0;
  for (const day of days)
    day.activities = day.activities.filter((activity) => {
      if (activity.kind !== "visit" || keep.has(activity)) return true;
      removed++;
      return false;
    });
  return removed;
}
