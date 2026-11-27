import { describe, expect, it } from "vitest";
import { validateCanaryPlan } from "../../scripts/check-production-generation.mjs";

function partialBudgetFixture(subtotal = 0) {
  const unknown = {
    amount: null,
    currency: "VND",
    scope: "group",
    status: "estimated",
  };
  const price = subtotal
    ? { ...unknown, amount: subtotal, status: "user_confirmed" }
    : unknown;
  const items = [
    {
      id: "meal",
      category: "food",
      label: "Breakfast",
      amount: subtotal || null,
    },
    { id: "visit", category: "activities", label: "Sightseeing", amount: null },
    {
      id: "outbound",
      category: "transport",
      label: "Hanoi → Da Nang",
      amount: null,
    },
    {
      id: "return",
      category: "transport",
      label: "Da Nang → Hanoi",
      amount: null,
    },
  ];
  const request = {
    num_days: 1,
    num_travelers: 1,
    currency: "VND",
    cities: ["da-nang"],
    planning: {
      journey: { origin: { label: "Hà Nội" }, return_to_origin: true },
    },
  };
  const plan = {
    currency: "VND",
    total_cost: subtotal,
    days: [
      {
        day_number: 1,
        date: "2027-01-01",
        city: "Da Nang",
        city_slug: "da-nang",
        activities: [
          {
            id: "meal",
            kind: "meal",
            name: "Breakfast",
            description: "Arrange breakfast",
            time: "08:00",
            duration_minutes: 30,
            price: { ...price },
            cost: subtotal || null,
          },
          {
            id: "visit",
            kind: "visit",
            name: "Sightseeing",
            description: "Explore the district",
            time: "10:00",
            duration_minutes: 60,
            price: { ...unknown },
            cost: null,
          },
        ],
      },
    ],
    transport_summary: [
      { id: "outbound", from: "Hanoi", to: "Da Nang", price: { ...unknown } },
      { id: "return", from: "Da Nang", to: "Hanoi", price: { ...unknown } },
    ],
    issues: [{ code: "BUDGET_INCOMPLETE", severity: "warning" }],
    budget_breakdown: {
      complete: false,
      total: subtotal,
      accommodation: 0,
      food: subtotal,
      activities: 0,
      transport: 0,
      contingency: 0,
      items,
      missing_items: items
        .filter((item) => item.amount === null)
        .map((item) => item.label),
    },
  };
  return { plan, request };
}

describe("production price completeness contract", () => {
  it.each([0, 100])(
    "accepts a disclosed partial subtotal of %s",
    (subtotal) => {
      const { plan, request } = partialBudgetFixture(subtotal);
      expect(() => validateCanaryPlan(plan, request)).not.toThrow();
    },
  );
  it.each([
    [
      "missing-price list",
      ({ plan }) => {
        plan.budget_breakdown.missing_items = [];
      },
    ],
    [
      "missing warning",
      ({ plan }) => {
        plan.issues = [];
      },
    ],
    [
      "undisclosed item",
      ({ plan }) => {
        plan.budget_breakdown.missing_items.pop();
      },
    ],
    [
      "false complete flag",
      ({ plan }) => {
        plan.budget_breakdown.complete = true;
      },
    ],
    [
      "incorrect subtotal",
      ({ plan }) => {
        plan.total_cost = 100;
        plan.budget_breakdown.total = 100;
        plan.budget_breakdown.food = 100;
      },
    ],
    [
      "unknown activity charged",
      ({ plan }) => {
        plan.days[0].activities[0].cost = 100;
      },
    ],
    [
      "unknown activity in budget",
      ({ plan }) => {
        plan.budget_breakdown.items[0].amount = 100;
        plan.budget_breakdown.food =
          plan.budget_breakdown.total =
          plan.total_cost =
            100;
      },
    ],
    [
      "unknown leg in budget",
      ({ plan }) => {
        plan.budget_breakdown.items[2].amount = 100;
        plan.budget_breakdown.transport =
          plan.budget_breakdown.total =
          plan.total_cost =
            100;
      },
    ],
    [
      "negative line item",
      ({ plan }) => {
        plan.budget_breakdown.items[0].amount = -1;
      },
    ],
    [
      "contingency on unknown prices",
      ({ plan }) => {
        plan.budget_breakdown.items.push({
          id: "contingency",
          category: "contingency",
          label: "Contingency",
          amount: 100,
        });
        plan.budget_breakdown.contingency =
          plan.budget_breakdown.total =
          plan.total_cost =
            100;
      },
    ],
    [
      "non-finite subtotal",
      ({ plan }) => {
        plan.total_cost = Infinity;
      },
    ],
    [
      "invalid activity price",
      ({ plan }) => {
        plan.days[0].activities[0].price.amount = -1;
      },
    ],
    [
      "missing activity price",
      ({ plan }) => {
        delete plan.days[0].activities[0].price;
      },
    ],
    [
      "wrong item currency",
      ({ plan }) => {
        plan.days[0].activities[0].price.currency = "USD";
      },
    ],
    [
      "schedule overlap",
      ({ plan }) => {
        plan.days[0].activities[1].time = "08:15";
      },
    ],
    [
      "wrong destination",
      ({ plan }) => {
        plan.days[0].city_slug = "paris";
      },
    ],
    [
      "missing main leg",
      ({ plan }) => {
        plan.transport_summary.pop();
      },
    ],
  ])("still rejects %s when prices are incomplete", (_name, mutate) => {
    const fixture = partialBudgetFixture();
    mutate(fixture);
    expect(() => validateCanaryPlan(fixture.plan, fixture.request)).toThrow();
  });
  it("accepts a fully priced free plan but rejects unknown prices marked as complete", () => {
    const { plan, request } = partialBudgetFixture();
    plan.issues = [];
    plan.budget_breakdown.complete = true;
    plan.budget_breakdown.missing_items = [];
    for (const item of plan.budget_breakdown.items) item.amount = 0;
    for (const item of [...plan.days[0].activities, ...plan.transport_summary])
      item.price = { amount: 0, currency: "VND", status: "user_confirmed" };
    expect(() => validateCanaryPlan(plan, request)).not.toThrow();
    plan.days[0].activities[0].price.amount = null;
    expect(() => validateCanaryPlan(plan, request)).toThrow(
      "Complete budget contains an unknown price",
    );
  });
});
