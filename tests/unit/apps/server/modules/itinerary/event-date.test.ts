import { describe, expect, it } from "vitest";
import {
  availableForTrip,
  availableOnDate,
  eventDate,
} from "../../../../../../apps/server/src/modules/itinerary/generation/event-date.js";

describe("dated event evidence", () => {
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
