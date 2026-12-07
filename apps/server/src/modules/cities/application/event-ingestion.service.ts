import { Inject, Injectable } from "@nestjs/common";
import {
  SQL_CLIENT,
  type SqlClient,
} from "../../../database/database.tokens.js";
import type { City } from "../domain/city.entity.js";
import { EventOccurrenceStore } from "../infrastructure/event-occurrence.store.js";
import { WikidataEventSource } from "./wikidata-event.source.js";

const validDate = (value: string | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

@Injectable()
export class EventIngestionService {
  constructor(
    @Inject(SQL_CLIENT) private readonly sql: SqlClient,
    private readonly store: EventOccurrenceStore,
    private readonly wikidata: WikidataEventSource,
  ) {}

  async refresh(city: City, startDate?: string, endDate?: string): Promise<boolean> {
    if (process.env.WIKIDATA_EVENTS_ENABLED !== "true") return false;
    const contact = process.env.WIKIDATA_CONTACT_URL;
    if (!contact || !/^https:\/\//.test(contact)) return false;
    if (!validDate(startDate) || !validDate(endDate) || startDate! > endDate!)
      return false;
    if (city.lat == null || city.lon == null) return false;
    const key = `wikidata:events:${city.slug}:${startDate}:${endDate}`;
    const cached = await this.sql.query(
      "select 1 from travel_external_cache where cache_key=$1 and expires_at>now()",
      [key],
    );
    if (cached.rows.length) return false;
    const lease = await this.sql.query(
      `insert into external_service_limits(name,next_allowed_at)
       values('wikidata-events',now()+interval '60 seconds')
       on conflict(name) do update set next_allowed_at=excluded.next_allowed_at
       where external_service_limits.next_allowed_at<=now() returning name`,
    );
    if (!lease.rows.length) return false;
    const observed = await this.wikidata.search(
      city,
      startDate!,
      endDate!,
      contact,
      AbortSignal.timeout(15_000),
    );
    const valid = observed.filter(
      (event) =>
        event.city_slug === city.slug &&
        event.local_start_date <= endDate! &&
        event.local_end_date >= startDate!,
    );
    const count = await this.store.upsert(valid);
    await this.sql.query(
      `insert into travel_external_cache(cache_key,body,expires_at)
       values($1,$2,now()+interval '1 day')
       on conflict(cache_key) do update set body=excluded.body,expires_at=excluded.expires_at`,
      [key, JSON.stringify({ count })],
    );
    return count > 0;
  }
}
