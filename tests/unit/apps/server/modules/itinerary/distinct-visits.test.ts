import { describe, expect, it } from "vitest";
import type { Activity, Itinerary, ItineraryDay } from "@travel/types";
import {
  assessRepeatedVisits,
  omitRepeatedVisits,
  repeatPolicyForTrip,
} from "../../../../../../apps/server/src/modules/itinerary/generation/distinct-visits";
import { reconcileBudget } from "../../../../../../apps/server/src/modules/itinerary/enrichment/travel-enrichment";
import { validateCanaryPlan } from "../../../../../../scripts/check-production-generation.mjs";
import names from "../../../../fixtures/ha-giang-repeated-visits.json";
function visit(name: string, extra: Partial<Activity> = {}): Activity {
  return {
    name,
    kind: "visit",
    evidence: { source: "ai_suggestion" },
    description: `Explore ${name}`,
    time: "09:00",
    duration: "60 min",
    duration_minutes: 60,
    category: "attraction",
    cost: null,
    currency: "VND",
    price: {
      amount: null,
      currency: "VND",
      scope: "person",
      status: "estimated",
    },
    maps_link: "",
    ...extra,
  };
}
function days(proposals: string[][]): ItineraryDay[] {
  return proposals.map((venues, index) => ({
    day_number: index + 1,
    date: `2027-01-${String(index + 1).padStart(2, "0")}`,
    title: "Day",
    city: "Ha Giang",
    city_slug: "ha-giang",
    daily_cost_estimate: 0,
    activities: venues.map((name, slot) =>
      visit(name, {
        id: `visit-${index}-${slot}`,
        time: ["09:00", "10:15", "14:00", "19:30"][slot]!,
      }),
    ),
  }));
}
describe("distinct generated sightseeing", () => {
  it("opens repeats at 10 days for one destination and 31 days for multiple destinations", () => {
    expect(repeatPolicyForTrip(9, 1).eligible).toBe(false);
    expect(repeatPolicyForTrip(10, 1).eligible).toBe(true);
    expect(repeatPolicyForTrip(30, 2).eligible).toBe(false);
    expect(repeatPolicyForTrip(31, 2).eligible).toBe(true);
    expect(repeatPolicyForTrip(31, 3).eligible).toBe(true);
  });

  it("allows a long-trip revisit only after checked alternatives are exhausted", () => {
    const proposals = Array.from({ length: 10 }, (_, index) => [
      index === 9 ? "Place 1" : `Place ${index + 1}`,
    ]);
    const planDays = days(proposals);
    const checked = new Map(planDays.map((day) => [day.day_number, [] as string[]]));
    const context = {
      totalDays: 10,
      destinationCount: 1,
      feasibleVenueNamesByDay: checked,
    };
    expect(assessRepeatedVisits(planDays, context)).toMatchObject({
      repeatCount: 1,
      maxRepeats: 3,
      violations: [],
    });
    expect(omitRepeatedVisits(planDays, context)).toBe(0);
    checked.set(10, ["Unused alternative"]);
    expect(assessRepeatedVisits(planDays, context).violations).toEqual([
      expect.objectContaining({ code: "REPEAT_ALTERNATIVE_AVAILABLE" }),
    ]);
  });

  it("enforces the 30 percent cap and keeps confirmed repeats visible as conflicts", () => {
    const planDays = days([
      ["A"], ["B"], ["C"], ["D"], ["E"], ["F"],
      ["A"], ["B"], ["C"], ["D"],
    ]);
    const context = {
      totalDays: 10,
      destinationCount: 1,
      feasibleVenueNamesByDay: new Map(
        planDays.map((day) => [day.day_number, [] as string[]]),
      ),
    };
    const assessment = assessRepeatedVisits(planDays, context);
    expect(assessment.repeatCount).toBe(4);
    expect(assessment.maxRepeats).toBe(3);
    expect(assessment.violations).toContainEqual(
      expect.objectContaining({ code: "REPEAT_LIMIT_EXCEEDED" }),
    );
    planDays[9]!.activities[0]!.locked = true;
    expect(omitRepeatedVisits(planDays, context)).toBeGreaterThan(0);
    expect(planDays[9]!.activities[0]!.name).toBe("D");
    const final = assessRepeatedVisits(planDays, context);
    expect(final.repeatCount).toBeLessThanOrEqual(final.maxRepeats);
  });

  it("blocks a repeated dated event without a separately sourced occurrence", () => {
    const planDays = days(Array.from({ length: 10 }, (_, index) => [
      index === 9 ? "Festival" : index === 0 ? "Festival" : `Place ${index}`,
    ]));
    for (const day of [planDays[0]!, planDays[9]!])
      day.activities[0]!.evidence = {
        source: "catalog",
        source_id: "event:11111111-1111-1111-1111-111111111111",
      };
    const assessment = assessRepeatedVisits(planDays, {
      totalDays: 10,
      destinationCount: 1,
      feasibleVenueNamesByDay: new Map(
        planDays.map((day) => [day.day_number, [] as string[]]),
      ),
      datedEventSourceIds: new Set([
        "event:11111111-1111-1111-1111-111111111111",
      ]),
    });
    expect(assessment.violations).toContainEqual(
      expect.objectContaining({ code: "REPEAT_DATED_EVENT" }),
    );
  });
  it("removes the recorded Ha Giang repeats without emptying later full days", () => {
    const planDays = days(names);
    const originalTimes = new Map(
      planDays.flatMap((day) =>
        day.activities.map((activity) => [activity.id, activity.time]),
      ),
    );
    const allNames = new Set(names.flat());
    expect(omitRepeatedVisits(planDays)).toBe(
      names.flat().length - allNames.size,
    );
    expect(planDays.every((day) => day.activities.length > 0)).toBe(true);
    expect(
      new Set(
        planDays.flatMap((day) =>
          day.activities.map((activity) => activity.name),
        ),
      ).size,
    ).toBe(allNames.size);
    for (const day of planDays)
      for (const activity of day.activities) {
        expect(allNames.has(activity.name)).toBe(true);
        expect(activity.time).toBe(originalTimes.get(activity.id));
        expect(activity.price?.amount).toBeNull();
      }
    expect(omitRepeatedVisits(planDays)).toBe(0);
  });
  it("reserves the shared venue for a day with no other candidate", () => {
    const planDays = days([["Shared", "Other"], ["Shared"], ["Last"]]);
    omitRepeatedVisits(planDays);
    expect(
      planDays.map((day) => day.activities.map((activity) => activity.name)),
    ).toEqual([["Other"], ["Shared"], ["Last"]]);
  });
  it("prefers coverage of full days when proposals cannot cover every day", () => {
    const planDays = days([["Only venue"], ["Only venue"], ["Only venue"]]);
    omitRepeatedVisits(planDays);
    expect(planDays.map((day) => day.activities.length)).toEqual([0, 1, 0]);
  });
  it("preserves user or locked stops and the selected catalog occurrence", () => {
    const planDays = days([
      ["User", "Locked", "Catalog"],
      ["User", "Locked", "Catalog"],
    ]);
    const first = planDays[0]!.activities;
    first[0]!.evidence = { source: "user" };
    first[1]!.locked = true;
    first[2]!.evidence = { source: "catalog" };
    first[2]!.price = {
      amount: 100,
      currency: "VND",
      scope: "person",
      status: "estimated",
      evidence: { source: "catalog", verified_at: new Date().toISOString() },
    };
    const anchors = structuredClone(first);
    omitRepeatedVisits(planDays);
    expect(planDays[0]!.activities).toEqual(anchors);
    expect(planDays[1]!.activities).toEqual([]);
  });
  it("retains intentional repeated user stops and unrelated meals/transfers", () => {
    const planDays = days([["User"], ["User"]]);
    for (const day of planDays)
      day.activities[0]!.evidence = { source: "user" };
    const meal = visit("Meal", { kind: "meal" });
    const transfer = visit("Transfer", { kind: "transfer" });
    planDays[1]!.activities.push(meal, transfer);
    const before = structuredClone(planDays);
    expect(omitRepeatedVisits(planDays)).toBe(0);
    expect(planDays).toEqual(before);
  });
  it("keeps independently confirmed booking prices even when venue evidence is catalog", () => {
    const planDays = days([["Booked"], ["Booked"]]);
    for (const day of planDays) {
      day.activities[0]!.evidence = { source: "catalog" };
      day.activities[0]!.price = {
        amount: 100,
        currency: "VND",
        scope: "person",
        status: "user_confirmed",
      };
    }
    const before = structuredClone(planDays);
    expect(omitRepeatedVisits(planDays)).toBe(0);
    expect(planDays).toEqual(before);
  });
  it("removes a duplicate generated catalog charge before recomputing the budget", () => {
    const planDays = days([["Catalog"], ["Catalog"]]);
    for (const day of planDays) {
      day.activities[0]!.evidence = { source: "catalog" };
      day.activities[0]!.price = {
        amount: 100,
        currency: "VND",
        scope: "person",
        status: "estimated",
        evidence: { source: "catalog", verified_at: new Date().toISOString() },
      };
    }
    const plan = {
      days: planDays,
      num_days: 2,
      num_travelers: 1,
      currency: "VND",
      hotels: [],
      transport_summary: [],
      issues: [],
      budget_breakdown: { total: 0 },
    } as Itinerary;
    expect(
      reconcileBudget(structuredClone(plan)).budget_breakdown.activities,
    ).toBe(200);
    omitRepeatedVisits(plan.days);
    expect(reconcileBudget(plan).budget_breakdown.activities).toBe(100);
  });
  it("normalizes names within a city and allows the same name in different cities", () => {
    const planDays = days([["Visit Park Museum"], ["Museum"], ["Museum"]]);
    planDays[2]!.city_slug = "other-city";
    expect(omitRepeatedVisits(planDays)).toBe(1);
    expect(planDays[2]!.activities[0]!.name).toBe("Museum");
  });
  it("reconciles removed charges and passes the existing production gate for the recorded pattern", () => {
    const planDays = days(names);
    for (const [index, day] of planDays.entries()) {
      for (const [meal, time] of [
        ["breakfast", "07:30"],
        ["lunch", "12:00"],
        ["dinner", "18:00"],
      ] as const)
        day.activities.push(
          visit(`${meal}-${index}`, {
            id: `${meal}-${index}`,
            kind: "meal",
            meal_slot: meal,
            category: "food",
            time,
            duration_minutes: 30,
          }),
        );
      day.activities.sort((a, b) => a.time.localeCompare(b.time));
    }
    const request = {
      num_days: 7,
      num_travelers: 2,
      currency: "VND",
      cities: ["ha-giang"],
      planning: {
        journey: { origin: { label: "Hanoi" }, return_to_origin: true },
      },
    };
    const plan = {
      days: planDays,
      num_days: 7,
      num_travelers: 2,
      currency: "VND",
      locale: "en",
      hotels: [],
      issues: [],
      transport_summary: [
        {
          id: "out",
          from: "Hanoi",
          to: "Ha Giang",
          recommended_mode: "car",
          price: {
            amount: null,
            currency: "VND",
            scope: "person",
            status: "estimated",
          },
        },
        {
          id: "back",
          from: "Ha Giang",
          to: "Hanoi",
          recommended_mode: "car",
          price: {
            amount: null,
            currency: "VND",
            scope: "person",
            status: "estimated",
          },
        },
      ],
      budget_breakdown: { total: 0 },
    } as Itinerary;
    expect(() =>
      validateCanaryPlan(reconcileBudget(structuredClone(plan)), request),
    ).toThrow("Sightseeing repeated before the trip-length threshold");
    omitRepeatedVisits(plan.days);
    reconcileBudget(plan);
    expect(() => validateCanaryPlan(plan, request)).not.toThrow();
    expect(
      plan.budget_breakdown.items?.filter(
        (item) => item.category === "activities",
      ),
    ).toHaveLength(new Set(names.flat()).size);
    expect(plan.total_cost).toBe(0);
    expect(plan.budget_breakdown.complete).toBe(false);
  });
});
