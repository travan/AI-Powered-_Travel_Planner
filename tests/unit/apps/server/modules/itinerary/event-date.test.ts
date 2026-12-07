import { describe, expect, it } from "vitest";
import {
  availableForTrip,
  availableOnDate,
  eventDate,
  eventEligibleOnDate,
  eventForEvidence,
  isEventEvidenceId,
} from "../../../../../../apps/server/src/modules/itinerary/generation/event-date.js";

describe("dated event evidence", () => {
  const now = Date.parse("2026-12-06T00:00:00Z");
  const event = {
    occurrence_id: "event:11111111-1111-1111-1111-111111111111",
    source_id: "Q12345",
    source_url: "https://www.wikidata.org/wiki/Q12345",
    license_url: "https://creativecommons.org/publicdomain/zero/1.0/",
    city_slug: "ha-giang",
    local_start_date: "2026-12-12",
    local_end_date: "2026-12-12",
    timezone: "Asia/Ho_Chi_Minh",
    status: "scheduled" as const,
    observed_at: "2026-12-05T00:00:00Z",
    verified_at: "2026-12-05T00:00:00Z",
  };

  it("requires the exact occurrence ID, city, date and fresh source", () => {
    expect(eventEligibleOnDate(event, "ha-giang", "2026-12-12", now)).toBe(true);
    expect(eventEligibleOnDate(event, "ha-giang", "2026-12-12", now + 86_400_001)).toBe(false);
    expect(eventEligibleOnDate(event, "ha-giang", "2026-12-11", now)).toBe(false);
    expect(eventEligibleOnDate(event, "hanoi", "2026-12-12", now)).toBe(false);
    expect(
      eventEligibleOnDate({ ...event, status: "cancelled" }, "ha-giang", "2026-12-12", now),
    ).toBe(false);
    expect(
      eventEligibleOnDate(
        { ...event, verified_at: "2026-10-01T00:00:00Z" },
        "ha-giang",
        "2026-12-12",
        now,
      ),
    ).toBe(false);
    const activity = {
      id: event.occurrence_id,
      title: "Festival",
      category: "event",
      tags: [],
      estimated_cost: null,
      currency: "VND",
      duration_minutes: null,
      source: "wikidata",
      event,
    };
    expect(
      eventForEvidence([activity], event.occurrence_id, "ha-giang", "2026-12-12", now),
    ).toBe(activity);
    expect(eventForEvidence([activity], "Q12345", "ha-giang", "2026-12-12", now)).toBeUndefined();
    expect(isEventEvidenceId(event.occurrence_id)).toBe(true);
  });
  it("only offers an event on its sourced date", () => {
    const tags = ["festival", "event_date:2026-12-12"];
    expect(eventDate(tags)).toBe("2026-12-12");
    expect(availableForTrip(tags, "2026-12-11", "2026-12-13")).toBe(true);
    expect(availableForTrip(tags, "2026-12-13", "2026-12-15")).toBe(false);
    expect(availableOnDate(tags, "2026-12-12")).toBe(true);
    expect(availableOnDate(tags, "2026-12-11")).toBe(false);
  });

  it("excludes invalid or undated events without restricting ordinary places", () => {
    expect(
      availableForTrip(["event_date:2026-02-30"], "2026-02-01", "2026-03-01"),
    ).toBe(false);
    expect(availableForTrip(["event_date:2026-12-12"])).toBe(false);
    expect(availableOnDate(["scenic"], "")).toBe(true);
  });
});
