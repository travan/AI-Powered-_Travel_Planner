import { afterEach, describe, expect, it, vi } from "vitest";
import { WikidataEventSource, wikidataEvents } from "../../../../../../apps/server/src/modules/cities/application/wikidata-event.source";
import { EventIngestionService } from "../../../../../../apps/server/src/modules/cities/application/event-ingestion.service";
import { validEventObservation } from "../../../../../../apps/server/src/modules/cities/infrastructure/event-occurrence.store";
import type { City } from "../../../../../../apps/server/src/modules/cities/domain/city.entity";

const city: City = {
  slug: "ha-giang",
  name: { en: "Ha Giang" },
  country: "VN",
  timezone: "Asia/Ho_Chi_Minh",
  currency: "VND",
  lat: 22.8,
  lon: 104.98,
  popular: false,
};
const row = {
  event: { value: "https://www.wikidata.org/entity/Q12345" },
  eventLabel: { value: "Sourced festival" },
  start: { value: "2026-12-12T00:00:00Z" },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("authorized dated event source", () => {
  it("normalizes and deduplicates CC0 observations without inventing availability", () => {
    const events = wikidataEvents([row, row], city, "2026-12-05T00:00:00Z");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      source: "wikidata",
      source_event_id: "Q12345",
      local_start_date: "2026-12-12",
      local_end_date: "2026-12-12",
      license_url: "https://creativecommons.org/publicdomain/zero/1.0/",
      status: "scheduled",
    });
    expect(validEventObservation(events[0]!)).toBe(true);
    expect(
      validEventObservation({ ...events[0]!, local_start_date: "2026-13-44" }),
    ).toBe(false);
    expect(wikidataEvents([{ ...row, start: { value: "2026-02-30" } }], city, "2026-12-05T00:00:00Z")).toEqual([]);
  });

  it("uses a bounded query and contact User-Agent through a mocked transport", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ results: { bindings: [row] } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const source = new WikidataEventSource();
    const events = await source.search(
      city,
      "2026-12-11",
      "2026-12-13",
      "https://example.org/contact",
      new AbortController().signal,
    );
    expect(events).toHaveLength(1);
    const [url, options] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("https://query.wikidata.org/sparql");
    expect(String(url)).toContain("LIMIT+50");
    expect(options.headers["User-Agent"]).toContain("https://example.org/contact");
  });

  it("keeps live ingestion opt-in and does not call the provider by default", async () => {
    vi.stubEnv("WIKIDATA_EVENTS_ENABLED", "false");
    const query = vi.fn();
    const upsert = vi.fn();
    const search = vi.fn();
    const ingestion = new EventIngestionService(
      { query } as never,
      { upsert } as never,
      { search } as never,
    );
    expect(await ingestion.refresh(city, "2026-12-11", "2026-12-13")).toBe(false);
    expect(query).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
  });
});
