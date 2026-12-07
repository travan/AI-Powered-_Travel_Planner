import { Injectable } from "@nestjs/common";
import type { City } from "../domain/city.entity.js";
import type {
  DatedEventSource,
  EventObservation,
} from "../domain/event-source.js";

type Binding = { value?: string };
type WikidataRow = {
  event?: Binding;
  eventLabel?: Binding;
  start?: Binding;
  end?: Binding;
};

const LICENSE = "https://creativecommons.org/publicdomain/zero/1.0/";
const QID = /^https:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/;
const validDate = (value: string) => {
  const date = value.slice(0, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
    ? date
    : undefined;
};

export function wikidataEvents(
  rows: WikidataRow[],
  city: City,
  observedAt: string,
): EventObservation[] {
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    const url = row.event?.value ?? "";
    const match = QID.exec(url);
    const title = row.eventLabel?.value?.trim() ?? "";
    const start = validDate(row.start?.value ?? "");
    const end = validDate(row.end?.value ?? "") ?? start;
    const key = `${match?.[1]}:${start}`;
    if (
      !match ||
      !start ||
      !end ||
      end < start ||
      title.length < 4 ||
      title.length > 180 ||
      title === match[1] ||
      seen.has(key)
    )
      return [];
    seen.add(key);
    return [{
      source: "wikidata",
      source_event_id: match[1]!,
      source_url: url,
      license_url: LICENSE,
      title,
      city_slug: city.slug,
      local_start_date: start,
      local_end_date: end,
      timezone: city.timezone,
      status: "scheduled" as const,
      observed_at: observedAt,
      verified_at: observedAt,
    }];
  });
}

@Injectable()
export class WikidataEventSource implements DatedEventSource {
  readonly name = "wikidata";

  async search(
    city: City,
    startDate: string,
    endDate: string,
    contact: string,
    signal: AbortSignal,
  ): Promise<EventObservation[]> {
    if (city.lat == null || city.lon == null) return [];
    // The bounded spatial search avoids making user destinations into SPARQL.
    const start = `${startDate}T00:00:00Z`;
    const end = `${endDate}T23:59:59Z`;
    const query = `PREFIX wd: <http://www.wikidata.org/entity/>\nPREFIX wdt: <http://www.wikidata.org/prop/direct/>\nPREFIX wikibase: <http://wikiba.se/ontology#>\nPREFIX bd: <http://www.bigdata.com/rdf#>\nPREFIX geo: <http://www.opengis.net/ont/geosparql#>\nPREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\nSELECT DISTINCT ?event ?eventLabel ?start ?end WHERE {
  SERVICE wikibase:around {
    ?event wdt:P625 ?point.
    bd:serviceParam wikibase:center "Point(${city.lon} ${city.lat})"^^geo:wktLiteral.
    bd:serviceParam wikibase:radius "20".
  }
  ?event wdt:P31/wdt:P279* wd:Q1656682.
  { { ?event wdt:P580 ?start. OPTIONAL { ?event wdt:P582 ?end. } }
    UNION { ?event wdt:P585 ?start. } }
  FILTER(?start <= "${end}"^^xsd:dateTime && COALESCE(?end, ?start) >= "${start}"^^xsd:dateTime)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "vi,en". }
} LIMIT 50`;
    const endpoint = new URL("https://query.wikidata.org/sparql");
    endpoint.searchParams.set("query", query);
    const response = await fetch(endpoint, {
      headers: {
        Accept: "application/sparql-results+json",
        "User-Agent": `TravelPlanner/1.0 (${contact})`,
      },
      redirect: "manual",
      signal,
    });
    if (!response.ok) throw new Error(`Wikidata event source HTTP ${response.status}`);
    const body: unknown = await response.json();
    const rows = (body as { results?: { bindings?: unknown } })?.results?.bindings;
    if (!Array.isArray(rows)) throw new Error("Invalid Wikidata event response");
    return wikidataEvents(rows as WikidataRow[], city, new Date().toISOString());
  }
}
