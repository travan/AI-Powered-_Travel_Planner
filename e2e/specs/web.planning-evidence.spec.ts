import { expect, test, type Page } from "./helpers/test-fixtures";
import { API_BASE_URL } from "./helpers/e2e-helpers";
import { queuedScenario } from "../fixtures/index.mjs";

import { itineraryTextSegments } from "../../packages/types/src/translation";

const trip = "11111111-1111-4111-8111-111111111111";
function sourcePlan() {
  const plan = structuredClone(queuedScenario.itinerary.itineraries[0]);
  Object.assign(plan, {
    schema_version: 2,
    version: 1,
    locale: "vi",
    currency: "VND",
    num_days: 1,
    num_travelers: 2,
    total_cost: 220000,
    locked_ids: [],
  });
  plan.transport_summary = [];
  plan.hotels = [];
  plan.restaurants = [];
  plan.days = [
    {
      id: "day",
      day_number: 1,
      date: "2026-12-01",
      city: "Singapore",
      title: "Ngày 1 tại Singapore",
      daily_cost_estimate: 220000,
      daily_budget_complete: false,
      activities: [
        {
          id: "skypark",
          name: "Marina Bay Sands SkyPark",
          city: "Singapore",
          kind: "visit",
          time: "16:30",
          duration: "60 min",
          duration_minutes: 60,
          description: "Khám phá toàn cảnh thành phố.",
          reason: "Ngắm thành phố từ trên cao.",
          evidence: {
            source: "catalog",
            url: "https://example.org/skypark",
            verified_at: "2026-11-29",
          },
          cost: null,
          currency: "VND",
          category: "attraction",
          maps_link: "",
          price: {
            amount: null,
            currency: "VND",
            scope: "person",
            status: "estimated",
            assumption:
              "Price unavailable: no verified price source. Excluded from the total.",
          },
        },
        {
          id: "return",
          name: "Trở về chỗ ở",
          city: "Singapore",
          kind: "transfer",
          time: "21:00",
          duration: "30 min",
          duration_minutes: 30,
          description:
            "Khung giờ dự kiến cho Trở về chỗ ở. Hãy xác nhận điều kiện, thời gian và giá trước khi đi.",
          cost: null,
          currency: "VND",
          category: "transport",
          maps_link: "",
          price: {
            amount: null,
            currency: "VND",
            scope: "group",
            status: "estimated",
          },
        },
        {
          id: "meal",
          name: "Ya Kun Kaya Toast",
          city: "Singapore",
          kind: "cafe",
          time: "17:45",
          duration: "30 min",
          cost: 100000,
          currency: "VND",
          category: "food",
          maps_link: "",
          price: {
            amount: 100000,
            currency: "VND",
            scope: "person",
            status: "user_confirmed",
            evidence: { source: "user" },
            original: { amount: 5, currency: "SGD" },
          },
        },
      ],
    },
  ];
  plan.budget_breakdown = {
    currency: "VND",
    total: 220000,
    food: 200000,
    contingency: 20000,
    complete: false,
    missing_items: ["Marina Bay Sands SkyPark", "Trở về chỗ ở"],
    items: [],
  };
  return plan;
}
async function openWorkspace(
  page: Page,
  plan: ReturnType<typeof sourcePlan>,
  tab = "plan",
) {
  await page.route(`**/api/itinerary/trips/${trip}`, (route) =>
    route.fulfill({ json: { itinerary: plan } }),
  );
  await page.route(`**/api/trips/${trip}/planning`, async (route) => {
    if (route.request().method() === "GET") await route.fulfill({ json: plan });
    else await route.fallback();
  });
  await page.goto("/plan");
  await page.evaluate(() => {
    const session = {
      access_token: "e2e-user-1",
      refresh_token: "e2e-refresh-e2e-user-1",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: {
        id: "e2e-user-1",
        email: "host@example.com",
        user_metadata: { full_name: "Host Traveler" },
      },
    };
    localStorage.setItem("horizon.mock.auth.session", JSON.stringify(session));
    document.cookie = `horizon_mock_auth=${encodeURIComponent(JSON.stringify(session))}; Path=/; Max-Age=86400; SameSite=Lax`;
  });
  await page.goto(`/trips/${trip}/workspace?tab=${tab}`);
}
test.beforeEach(async ({ request }) => {
  await request.post(`${API_BASE_URL}/__e2e/reset-business-fixtures`);
});

test("unknown prices, cached EN/VI content and grouped notifications match the photographed cases", async ({
  page,
}) => {
  const plan = sourcePlan();
  let posts = 0;
  await page.route(
    `**/api/trips/${trip}/planning/translations`,
    async (route) => {
      if (route.request().method() !== "GET") posts++;
      await route.fulfill({
        json: {
          source_version: "v1",
          source: plan,
          translations: [
            {
              id: "english",
              target_locale: "en",
              source_version: "v1",
              stale: false,
              texts: {
                ...itineraryTextSegments(plan),
                "days.0.activities.0.reason": "See the city from above.",
                "days.0.activities.0.price.assumption":
                  "Check the entrance fee before visiting.",
                "days.0.activities.0.description": "Explore the city skyline.",
              },
            },
          ],
        },
      });
    },
  );
  await page.route("**/api/notifications", (route) =>
    route.fulfill({
      json: {
        items: ["checklist", "trip", "invite", "member"].map((category, i) => ({
          id: `${i}`,
          subject_id: `${i}`,
          trip_id: trip,
          trip_title: "Singapore trip",
          category,
          event: "updated",
          read_at: null,
          created_at: new Date().toISOString(),
        })),
        next: null,
      },
    }),
  );
  await openWorkspace(page, plan);
  const panel = page.getByTestId("web-saved-ai-plan");
  await expect(
    panel.getByText("Explore the city skyline.", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", {
      name: "Return to accommodation",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "Day 1 in Singapore", exact: true }),
  ).toBeVisible();
  const skypark = panel.locator("article").filter({
    has: page.getByRole("heading", {
      name: "Marina Bay Sands SkyPark",
      exact: true,
    }),
  });
  await expect(skypark).toContainText("Not estimated yet");
  await expect(skypark).toContainText("See the city from above.");
  await expect(skypark).toContainText(
    "Check the entrance fee before visiting.",
  );
  await skypark.locator("details summary").click();
  await expect(
    skypark.getByRole("link", { name: "View source" }),
  ).toHaveAttribute("href", "https://example.org/skypark");
  await expect(skypark).not.toContainText("150,000");
  await expect(panel).toContainText("Subtotal of priced items");
  await expect(panel).toContainText("220,000");
  await expect(panel).toContainText(
    "Provisional time for Return to accommodation",
  );
  await page.getByRole("button", { name: "VI", exact: true }).click();
  await expect(
    panel.getByRole("heading", { name: "Trở về chỗ ở", exact: true }),
  ).toBeVisible();
  await expect(skypark).toContainText("Chưa dự tính được");
  await expect(skypark).toContainText("Ngắm thành phố từ trên cao.");
  await expect(panel).toContainText("Tạm tính các khoản đã có giá");
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(
    panel.getByText("Explore the city skyline.", { exact: true }),
  ).toBeVisible();
  expect(posts).toBe(0);
  await page
    .getByRole("button", { name: "Notifications", exact: true })
    .click();
  const notifications = page.getByRole("region", {
    name: "Notifications",
    exact: true,
  });
  await expect(notifications.locator("details")).toHaveCount(1);
  await expect(notifications.locator("summary")).toContainText(
    "Singapore trip",
  );
  expect(
    await panel.evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/planning-${test.info().project.name}.png`,
    fullPage: true,
  });
});

test("missing translation reports failure once, retries explicitly and ignores a late response after switching to VI", async ({
  page,
}) => {
  const plan = sourcePlan();
  let posts = 0;
  let release: (() => void) | undefined;
  await page.route(
    `**/api/trips/${trip}/planning/translations`,
    async (route) => {
      if (route.request().method() === "GET")
        return route.fulfill({
          json: { source_version: "v1", source: plan, translations: [] },
        });
      posts++;
      if (posts === 1)
        return route.fulfill({
          status: 503,
          json: { code: "TRANSLATION_FAILED" },
        });
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      await route.fulfill({
        json: {
          translation: {
            id: "english",
            target_locale: "en",
            source_version: "v1",
            stale: false,
            texts: {
              ...itineraryTextSegments(plan),
              "days.0.activities.0.description": "Late English text",
            },
          },
        },
      });
    },
  );
  await openWorkspace(page, plan);
  const panel = page.getByTestId("web-saved-ai-plan");
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel).toContainText("original language");
  expect(posts).toBe(1);
  await panel.getByRole("button", { name: /Retry/ }).click();
  await expect.poll(() => posts).toBe(2);
  await expect(
    panel
      .getByRole("status")
      .filter({ hasText: /Queued|Translat|Waiting/i })
      .first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "VI", exact: true }).click();
  const lateResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/trips/${trip}/planning/translations`) &&
      response.request().method() === "POST",
  );
  release!();
  await lateResponse;
  await expect(
    panel.getByRole("heading", { name: "Trở về chỗ ở", exact: true }),
  ).toBeVisible();
  await expect(panel).not.toContainText("Late English text");
  expect(posts).toBe(2);
});

test("checkboxes remain local until one save, with discard producing no write", async ({
  page,
}) => {
  const plan = sourcePlan();
  const writes: unknown[] = [];
  await page.route(`**/api/trips/${trip}/accommodations`, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route(`**/api/trips/${trip}/itinerary-revisions`, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route(`**/api/trips/${trip}/planning-checklist`, (route) =>
    route.fulfill({
      json: [
        {
          id: "11111111-1111-4111-8111-111111111112",
          title: "Confirm SkyPark ticket",
          status: "todo",
        },
      ],
    }),
  );
  await page.route(`**/api/trips/${trip}/planning`, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    writes.push(route.request().postDataJSON());
    await route.fulfill({
      json: { ...plan, version: 2, locked_ids: ["skypark"] },
    });
  });
  await openWorkspace(page, plan, "revisions");
  const selections = page.getByRole("region", {
    name: "Planning selections",
    exact: true,
  });
  await selections
    .getByRole("checkbox", { name: "Confirm SkyPark ticket" })
    .check();
  await selections.getByText("Items to keep", { exact: true }).click();
  await selections
    .getByRole("checkbox", { name: "Day 1: Marina Bay Sands SkyPark" })
    .check();
  expect(writes).toEqual([]);
  await selections.getByRole("button", { name: "Discard changes" }).click();
  await expect(
    selections.getByRole("checkbox", { name: "Confirm SkyPark ticket" }),
  ).not.toBeChecked();
  expect(writes).toEqual([]);
  await selections
    .getByRole("checkbox", { name: "Confirm SkyPark ticket" })
    .check();
  await selections
    .getByRole("checkbox", { name: "Day 1: Marina Bay Sands SkyPark" })
    .check();
  await selections.getByRole("button", { name: "Save selections" }).click();
  await expect(selections.getByRole("status")).toHaveText("Selections saved.");
  expect(writes).toEqual([
    {
      expected_version: 1,
      locked_ids: ["skypark"],
      checklist_updates: [
        {
          id: "11111111-1111-4111-8111-111111111112",
          status: "done",
          expected_status: "todo",
        },
      ],
    },
  ]);
});
