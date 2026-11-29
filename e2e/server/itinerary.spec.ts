import { resolveQueuedGeneration } from "./queued-generation";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
const { Client } = createRequire(`${process.cwd()}/apps/server/package.json`)(
  "pg",
);
let db: any;
let userId: string;
let token: string;

test.setTimeout(90_000);
const resolveGeneration = (body: any) => resolveQueuedGeneration(db, body);

test.beforeAll(async () => {
  db = new Client({ connectionString: process.env.E2E_POSTGRES_URL });
  await db.connect();
  // Identified city fixture; unknown free text must no longer create canonical cities.
  await db.query(
    `insert into cities(slug,name,country,timezone,currency,lat,lon,popular) values('tokyo','{"en":"Tokyo","vi":"Tokyo"}','JP','Asia/Tokyo','JPY',35.68,139.69,false) on conflict(slug) do nothing`,
  );
});
test.afterAll(async () => {
  await db?.end();
});
test.beforeEach(async ({ request }) => {
  userId = "";
  await request.post("http://127.0.0.1:3349/scenario", {
    data: { mode: "success" },
  });
  const signup = await request.post("/api/auth/register", {
    data: {
      email: `ai-${randomUUID()}@test.invalid`,
      password: "Test-password-9x!",
      full_name: "AI E2E",
    },
  });
  expect(signup.ok()).toBeTruthy();
  const body = await signup.json();
  userId = body.user.id;
  token = body.session.access_token;
});
test.afterEach(async () => {
  if (!userId) return;
  await db.query("delete from trips where owner_user_id = $1", [userId]);
  await db.query("delete from itineraries where user_id = $1", [userId]);
  await db.query("delete from users where id = $1", [userId]);
});
const input = {
  cities: ["tokyo"],
  city_names: ["Tokyo"],
  num_days: 1,
  currency: "USD",
  trip_style: "mid_range",
  num_travelers: 1,
};

test("Qwen response is normalized, persisted, catalogued, saved idempotently and reopened", async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.post("/api/itinerary/generate", {
    headers,
    data: input,
  });
  expect(response.ok()).toBeTruthy();
  const generated = await resolveGeneration(await response.json());
  expect(generated.status).toBe("cached");
  expect(generated.cache_hit).toBe(false);
  expect(generated.result.days[0].activities[0].name).toBe("Senso-ji");
  // Provider numbers have no independently verified price evidence.
  expect(generated.result.days[0].activities[0].cost).toBeNull();
  expect(generated.result.total_cost).toBe(0);
  expect(generated.result.budget_breakdown.complete).toBe(false);
  expect(
    generated.result.budget_breakdown.missing_items.length,
  ).toBeGreaterThan(0);
  expect(generated.result.ai_usage).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        provider: "ollama",
        model: "qwen3.5:9b",
        operation: "detail",
        input_tokens: 320,
        output_tokens: 180,
        total_tokens: 500,
        duration_ms: 2400,
      }),
    ]),
  );
  expect(generated.result.issues).toEqual(
    expect.arrayContaining([expect.objectContaining({ code: "MEAL_MISSING" })]),
  );
  const stored = await db.query(
    "select status, result from itineraries where id = $1",
    [generated.itinerary_id],
  );
  expect(stored.rows[0].status).toBe("complete");
  expect(stored.rows[0].result).toEqual(generated.result);
  const reopenedItinerary = await request.get(
    `/api/itinerary/${generated.itinerary_id}`,
    { headers },
  );
  expect(reopenedItinerary.ok()).toBeTruthy();
  expect((await reopenedItinerary.json()).itineraries[0].ai_usage).toEqual(
    generated.result.ai_usage,
  );
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "select status from city_catalog_ingestion_jobs where itinerary_id = $1",
            [generated.itinerary_id],
          )
        ).rows[0]?.status,
    )
    .toBe("completed");
  const save = await request.post(
    `/api/itinerary/${generated.itinerary_id}/save`,
    { headers },
  );
  expect(save.ok()).toBeTruthy();
  const saved = await save.json();
  const repeated = await request.post(
    `/api/itinerary/${generated.itinerary_id}/save`,
    { headers },
  );
  expect(await repeated.json()).toEqual(saved);
  const reopened = await request.get(`/api/itinerary/trips/${saved.trip_id}`, {
    headers,
  });
  expect(reopened.ok()).toBeTruthy();
  expect((await reopened.json()).itinerary.days[0].activities[0].name).toBe(
    "Senso-ji",
  );
});

test("an arbitrary city with an empty catalog uses model output, persists it, and reuses learned catalog data", async ({
  request,
}) => {
  const name = `New Harbor ${randomUUID().slice(0, 8)}`;
  const venue = `Hilltop Observatory ${randomUUID().slice(0, 8)}`;
  const headers = { Authorization: `Bearer ${token}` };
  const fixtureSlug = `harbor-${randomUUID().slice(0, 8)}`;
  await db.query(
    `insert into cities(slug,name,country,timezone,currency,lat,lon,popular) values($1,$2,'JP','Asia/Tokyo','JPY',35.68,139.69,false)`,
    [fixtureSlug, { en: name, vi: name }],
  );
  await request.post("http://127.0.0.1:3349/scenario", {
    data: { mode: "dynamic-city", city: { name, venue } },
  });
  const data = { ...input, cities: [fixtureSlug], city_names: [name] };
  const first = await request.post("/api/itinerary/generate", {
    headers,
    data,
  });
  expect(first.ok()).toBeTruthy();
  const firstBody = await resolveGeneration(await first.json());
  expect(firstBody.status).toBe("cached");
  expect(firstBody.result.days[0].activities[0].name).toBe(venue);
  expect(firstBody.result.days[0].city).toBe(name);

  const cityRows = await db.query(
    "select slug from cities where name->>'en' = $1",
    [name],
  );
  expect(cityRows.rows).toHaveLength(1);
  const slug = cityRows.rows[0].slug;
  try {
    await expect
      .poll(
        async () =>
          (
            await db.query(
              "select status from city_catalog_ingestion_jobs where itinerary_id = $1",
              [firstBody.itinerary_id],
            )
          ).rows[0]?.status,
      )
      .toBe("completed");
    expect(
      (
        await db.query(
          "select title, source from activity_catalog where city_slug = $1",
          [slug],
        )
      ).rows,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: venue, source: "ai_generated" }),
      ]),
    );

    const second = await request.post("/api/itinerary/generate", {
      headers,
      data,
    });
    expect(second.ok()).toBeTruthy();
    const secondBody = await resolveGeneration(await second.json());
    expect(secondBody).toMatchObject({
      cache_hit: true,
      itinerary_id: firstBody.itinerary_id,
    });
    expect(
      (await db.query("select slug from cities where name->>'en' = $1", [name]))
        .rows,
    ).toHaveLength(1);
    expect(
      (await (await request.get("http://127.0.0.1:3349/calls")).json()).count,
    ).toBe(2);

    const changed = await request.post("/api/itinerary/generate", {
      headers,
      data: { ...data, budget: 750 },
    });
    expect(changed.ok()).toBeTruthy();
    const changedBody = await resolveGeneration(await changed.json());
    expect(changedBody.cache_hit).toBe(false);
    expect(changedBody.itinerary_id).not.toBe(firstBody.itinerary_id);
    const calls = await (
      await request.get("http://127.0.0.1:3349/calls")
    ).json();
    expect(calls.count).toBe(4);
    expect(calls.prompts[0]).toContain(name);
    expect(calls.prompts[0]).not.toContain(venue);
    expect(calls.prompts[2]).toContain(venue);

    const refreshed = await request.post("/api/itinerary/generate", {
      headers,
      data: { ...data, force_refresh: true },
    });
    expect(refreshed.ok()).toBeTruthy();
    expect((await resolveGeneration(await refreshed.json())).cache_hit).toBe(
      false,
    );
    expect(
      (await (await request.get("http://127.0.0.1:3349/calls")).json()).count,
    ).toBe(6);

    const other = await request.post("/api/auth/register", {
      data: {
        email: `cache-${randomUUID()}@test.invalid`,
        password: "Test-password-9x!",
      },
    });
    expect(other.ok()).toBeTruthy();
    const otherUser = await other.json();
    try {
      const privateResult = await request.post("/api/itinerary/generate", {
        headers: { Authorization: `Bearer ${otherUser.session.access_token}` },
        data,
      });
      expect(privateResult.ok()).toBeTruthy();
      expect(
        (await resolveGeneration(await privateResult.json())).cache_hit,
      ).toBe(false);
      expect(
        (await (await request.get("http://127.0.0.1:3349/calls")).json()).count,
      ).toBe(8);
    } finally {
      await db.query("delete from itineraries where user_id = $1", [
        otherUser.user.id,
      ]);
      await db.query("delete from users where id = $1", [otherUser.user.id]);
    }
  } finally {
    await db.query("delete from itineraries where user_id = $1", [userId]);
    await db.query("delete from activity_catalog where city_slug = $1", [slug]);
    await db.query("delete from place_catalog where city_slug = $1", [slug]);
    await db.query("delete from cities where slug = $1", [slug]);
  }
});

test("a sparse destination retrieves sourced places before AI composition", async ({
  request,
}) => {
  const name = `Cloud Village ${randomUUID().slice(0, 8)}`;
  const venue = `Ridge Viewpoint ${randomUUID().slice(0, 8)}`;
  const slug = `cloud-village-${randomUUID().slice(0, 8)}`;
  await db.query(
    `insert into cities(slug,name,country,timezone,currency,lat,lon,popular)
     values($1,$2,'VN','Asia/Ho_Chi_Minh','VND',21.2,104.4,false)`,
    [slug, { en: name, vi: name }],
  );
  await request.post("http://127.0.0.1:3349/scenario", {
    data: { mode: "dynamic-source", city: { name, venue } },
  });
  const response = await request.post("/api/itinerary/generate", {
    headers: { Authorization: `Bearer ${token}` },
    data: { ...input, cities: [slug], city_names: [name] },
  });
  expect(response.ok()).toBeTruthy();
  const body = await resolveGeneration(await response.json());
  expect(body.status).toBe("cached");
  expect(body.result.days[0].activities[0]).toMatchObject({
    name: venue,
    evidence: {
      source: "catalog",
      url: "https://www.openstreetmap.org/node/987654321",
    },
  });
  const stored = await db.query(
    `select current_name, source, contact_info->>'source_url' as source_url
     from places where city_slug=$1`,
    [slug],
  );
  expect(stored.rows).toEqual([
    expect.objectContaining({
      current_name: venue,
      source: "crawler",
      source_url: "https://www.openstreetmap.org/node/987654321",
    }),
  ]);
  const calls = await (await request.get("http://127.0.0.1:3349/calls")).json();
  expect(calls.prompts[0]).toContain(venue);
  expect(calls.prompts[0]).toContain(
    "https://www.openstreetmap.org/node/987654321",
  );
});

for (const [mode, code] of [
  ["http-error", "AI_UNAVAILABLE"],
  ["malformed", "AI_UNAVAILABLE"],
  ["empty", "AI_UNAVAILABLE"],
  ["no-days", "NO_ITINERARY"],
]) {
  test(`persists ${mode} failure without creating a catalog job`, async ({
    request,
  }) => {
    await request.post("http://127.0.0.1:3349/scenario", { data: { mode } });
    const response = await request.post("/api/itinerary/generate", {
      headers: { Authorization: `Bearer ${token}` },
      data: input,
    });
    expect(response.ok()).toBeTruthy();
    expect(await resolveGeneration(await response.json())).toMatchObject({
      status: "unsupported",
      code,
    });
    const rows = await db.query(
      "select id, status, result from itineraries where user_id = $1",
      [userId],
    );
    expect(rows.rows.length).toBeGreaterThanOrEqual(1);
    expect(rows.rows[0]).toMatchObject({
      status: "failed",
      result: { error: { provider: "ollama", code } },
    });
    if (mode !== "http-error") {
      expect(rows.rows[0].result.ai_usage).toEqual([
        expect.objectContaining({
          input_tokens: 320,
          output_tokens: 180,
          total_tokens: 500,
        }),
      ]);
    }
    const jobs = await db.query(
      "select id from city_catalog_ingestion_jobs where itinerary_id = $1",
      [rows.rows[0].id],
    );
    expect(jobs.rows).toHaveLength(0);
    const save = await request.post(`/api/itinerary/${rows.rows[0].id}/save`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(save.status()).toBe(404);
  });
}

test("rejects generic AI venues without persisting them into the catalog", async ({
  request,
}) => {
  await request.post("http://127.0.0.1:3349/scenario", {
    data: { mode: "generic-name" },
  });
  const response = await request.post("/api/itinerary/generate", {
    headers: { Authorization: `Bearer ${token}` },
    data: input,
  });
  expect(response.ok()).toBeTruthy();
  expect(await resolveGeneration(await response.json())).toMatchObject({
    status: "unsupported",
    code: "AI_DAY_INVALID",
  });
  const catalog = await db.query(
    "select id from city_catalog_ingestion_jobs where itinerary_id in (select id from itineraries where user_id=$1)",
    [userId],
  );
  expect(catalog.rows).toHaveLength(0);
});

test("guest search draft can be claimed and retrieved as the same stored request", async ({
  request,
}) => {
  const guest_key = randomUUID();
  const draft = await request.post("/api/search-drafts", {
    data: {
      guest_key,
      prompt_text: "Tokyo for one day",
      search_payload: input,
    },
  });
  expect(draft.ok()).toBeTruthy();
  const created = await draft.json();
  try {
    const claimed = await request.post(
      `/api/search-drafts/${created.id}/claim`,
      { headers: { Authorization: `Bearer ${token}` }, data: { guest_key } },
    );
    expect(claimed.ok()).toBeTruthy();
    expect(await claimed.json()).toMatchObject({
      id: created.id,
      user_id: userId,
      status: "claimed",
      search_payload: input,
    });
    const again = await request.post(`/api/search-drafts/${created.id}/claim`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { guest_key },
    });
    expect(again.ok()).toBeTruthy();
    expect(await again.json()).toMatchObject({
      id: created.id,
      user_id: userId,
      search_payload: input,
    });
    const wrongKey = await request.post(
      `/api/search-drafts/${created.id}/claim`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { guest_key: randomUUID() },
      },
    );
    expect(wrongKey.status()).toBe(404);
    const other = await request.post("/api/auth/register", {
      data: {
        email: `other-${randomUUID()}@test.invalid`,
        password: "Test-password-9x!",
      },
    });
    const otherUser = await other.json();
    try {
      const stolen = await request.post(
        `/api/search-drafts/${created.id}/claim`,
        {
          headers: {
            Authorization: `Bearer ${otherUser.session.access_token}`,
          },
          data: { guest_key },
        },
      );
      expect(stolen.status()).toBe(404);
    } finally {
      await db.query("delete from users where id = $1", [otherUser.user.id]);
    }
  } finally {
    await db.query("delete from search_drafts where id = $1", [created.id]);
  }
});

test("unknown cities require identification; Vietnamese aliases reuse the canonical city", async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  const name = `Unknown ${randomUUID()}`;
  const cacheKey = `nominatim:city:${name.toLowerCase()}`;
  await db.query(
    "insert into travel_external_cache(cache_key,body,expires_at) values($1,'[]',now()+interval '5 minutes')",
    [cacheKey],
  );
  try {
    const unknown = await request.post("/api/cities", {
      headers,
      data: { name },
    });
    expect(unknown.status()).toBe(400);
    expect((await unknown.json()).code).toBe("CITY_UNRESOLVED");
  } finally {
    await db.query("delete from travel_external_cache where cache_key=$1", [
      cacheKey,
    ]);
  }
  const known = await request.post("/api/cities", {
    headers,
    data: { name: "Đà Lạt" },
  });
  expect(known.ok()).toBeTruthy();
  expect(await known.json()).toMatchObject({
    slug: "da-lat",
    name: { en: "Da Lat", vi: "Đà Lạt" },
  });
  const alias = await request.post("/api/cities", {
    headers,
    data: { name: "Dalat" },
  });
  expect((await alias.json()).slug).toBe("da-lat");
});

test("saved workspace supports activities, participation, transport, bills, expenses, review and audit", async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  async function call(
    method: "get" | "post" | "patch",
    path: string,
    data?: unknown,
  ) {
    const response = await request[method](path, { headers, data });
    expect(
      response.ok(),
      `${method} ${path}: ${await response.text()}`,
    ).toBeTruthy();
    return resolveGeneration(await response.json());
  }
  const generated = await call("post", "/api/itinerary/generate", input);
  const { trip_id } = await call(
    "post",
    `/api/itinerary/${generated.itinerary_id}/save`,
  );
  const base = `/api/trips/${trip_id}`;
  expect((await call("get", "/api/trips")).length).toBeGreaterThan(0);
  expect((await call("get", base)).id).toBe(trip_id);
  expect(await call("get", `${base}/members`)).toEqual(
    expect.arrayContaining([expect.objectContaining({ userId, role: "host" })]),
  );
  expect(await call("get", `${base}/membership`)).toMatchObject({
    role: "host",
  });
  const activity = await call("post", `${base}/activities`, {
    title: "Temple visit",
    category: "attraction",
    currency: "USD",
  });
  expect(
    await call("patch", `${base}/activities/${activity.id}`, {
      title: "Morning temple visit",
    }),
  ).toMatchObject({ title: "Morning temple visit" });
  expect(
    await call(
      "patch",
      `${base}/activities/${activity.id}/participants/${userId}`,
      { status: "joined" },
    ),
  ).toMatchObject({ status: "joined" });
  const transport = await call("post", `${base}/transport-bookings`, {
    mode: "train",
    origin_name: "Tokyo",
    destination_name: "Asakusa",
    price: 5,
    currency: "USD",
    participant_user_ids: [userId],
  });
  expect(
    await call("patch", `${base}/transport-bookings/${transport.id}`, {
      booking_status: "ticketed",
    }),
  ).toMatchObject({ bookingStatus: "ticketed" });
  expect(await call("get", `${base}/transport-bookings`)).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: transport.id })]),
  );
  const bill = await call("post", `${base}/bills`, {
    activity_id: activity.id,
    raw_text: "Temple tickets total 10 USD",
    total_amount: 10,
    currency: "USD",
  });
  expect(
    await call("patch", `/api/bills/${bill.id}`, {
      merchant_name: "Temple tickets",
    }),
  ).toMatchObject({ merchantName: "Temple tickets" });
  expect((await call("get", `/api/bills/${bill.id}`)).id).toBe(bill.id);
  const expense = await call("post", `${base}/expenses`, {
    title: "Temple tickets",
    amount: 10,
    currency: "USD",
    activity_id: activity.id,
    bill_upload_id: bill.id,
    participant_user_ids: [userId],
    split_strategy: "equal",
  });
  expect(expense.splits).toHaveLength(1);
  expect(
    await call("patch", `${base}/expenses/${expense.id}`, {
      title: "Confirmed tickets",
    }),
  ).toMatchObject({ title: "Confirmed tickets" });
  expect(
    await call(
      "patch",
      `${base}/expenses/${expense.id}/splits/${expense.splits[0].id}`,
      { status: "settled" },
    ),
  ).toMatchObject({ status: "settled" });
  expect(await call("get", `${base}/expenses`)).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: expense.id })]),
  );
  expect(Array.isArray(await call("get", `${base}/activities`))).toBe(true);
  expect(Array.isArray(await call("get", `${base}/review-queue`))).toBe(true);
  expect(Array.isArray(await call("get", `${base}/data-quality-signals`))).toBe(
    true,
  );
  expect((await call("get", `${base}/audit-logs`)).length).toBeGreaterThan(0);
  expect(
    Array.isArray(
      await call("get", "/api/recommendations/places?citySlug=tokyo"),
    ),
  ).toBe(true);
  expect(
    Array.isArray(await call("get", "/api/activities/catalog?citySlug=tokyo")),
  ).toBe(true);
});

test("invites, share links, member roles and contributor review persist through the real API", async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  async function call(
    method: "get" | "post" | "patch",
    path: string,
    data?: unknown,
    auth = headers,
  ) {
    const response = await request[method](path, { headers: auth, data });
    expect(
      response.ok(),
      `${method} ${path}: ${await response.text()}`,
    ).toBeTruthy();
    return resolveGeneration(await response.json());
  }
  const guest = await call("post", "/api/auth/register", {
    email: `guest-${randomUUID()}@test.invalid`,
    password: "Test-password-9x!",
    full_name: "Guest",
  });
  const guestHeaders = {
    Authorization: `Bearer ${guest.session.access_token}`,
  };
  try {
    const generated = await call("post", "/api/itinerary/generate", input);
    const { trip_id } = await call(
      "post",
      `/api/itinerary/${generated.itinerary_id}/save`,
    );
    const base = `/api/trips/${trip_id}`;
    const invite = await call("post", `${base}/invites`, {
      email: guest.user.email,
      role: "contributor",
    });
    expect(
      await call(
        "post",
        "/api/trips/join/invite",
        { token: invite.token },
        guestHeaders,
      ),
    ).toMatchObject({ userId: guest.user.id, role: "contributor" });
    const activity = await call(
      "post",
      `${base}/activities`,
      { title: "Contributor temple", currency: "USD", category: "attraction" },
      guestHeaders,
    );
    expect(activity.status).toBe("pending_review");
    expect(await call("get", `${base}/review-queue`)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ entityId: activity.id }),
      ]),
    );
    await call("patch", `${base}/review-submissions`, {
      entity_type: "activity",
      entity_id: activity.id,
      decision: "approved",
    });
    expect(await call("get", `${base}/activities`)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: activity.id, status: "approved" }),
      ]),
    );
    expect(
      await call("patch", `${base}/members/${guest.user.id}`, {
        role: "viewer",
      }),
    ).toMatchObject({ role: "viewer" });
    const shared = await call("patch", `${base}/share-link`, {
      enabled: true,
      role: "viewer",
    });
    expect(
      await call(
        "post",
        "/api/trips/join/share-link",
        { token: shared.shareToken },
        guestHeaders,
      ),
    ).toMatchObject({ userId: guest.user.id, status: "active" });
    await call("patch", `${base}/share-link`, {
      enabled: false,
      role: "viewer",
    });
  } finally {
    await db.query("delete from trips where owner_user_id = $1", [userId]);
    await db.query("delete from users where id = $1", [guest.user.id]);
  }
});
