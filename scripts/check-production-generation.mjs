import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { canarySession } from "./production-canary-auth.mjs";
import { planningCanaryCases } from "./planning-canary-cases.mjs";

const key = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function validateCanaryPlan(plan, request) {
  assert.equal(plan.days?.length, request.num_days, "Wrong day count");
  assert.equal(plan.currency, request.currency, "Wrong currency");
  assert.ok(
    Number.isFinite(plan.total_cost) && plan.total_cost >= 0,
    "Invalid successful plan cost",
  );
  if (request.budget !== undefined && plan.total_cost > request.budget)
    assert.ok(
      plan.issues?.some(
        (issue) =>
          issue.code === "OVER_BUDGET" &&
          issue.severity === "warning" &&
          issue.params?.currency === plan.currency &&
          issue.params?.amount === plan.total_cost - request.budget,
      ),
      "Over-budget plan is missing an accurate warning",
    );
  const breakdown = plan.budget_breakdown;
  assert.equal(
    typeof breakdown?.complete,
    "boolean",
    "Missing budget completeness",
  );
  const partial = !breakdown.complete;
  const missing = breakdown.missing_items ?? [];
  assert.ok(
    Array.isArray(missing) &&
      missing.every((label) => typeof label === "string" && label.trim()),
    "Invalid missing-price list",
  );
  assert.equal(
    new Set(missing).size,
    missing.length,
    "Duplicate missing-price entries",
  );
  if (partial) {
    assert.ok(
      missing.length > 0,
      "Partial budget has no missing-price entries",
    );
    assert.ok(
      plan.issues?.some(
        (issue) =>
          issue.code === "BUDGET_INCOMPLETE" && issue.severity === "warning",
      ),
      "Partial budget is missing its warning",
    );
  } else {
    assert.equal(missing.length, 0, "Complete budget lists missing prices");
    assert.ok(
      !plan.issues?.some((issue) => issue.code === "BUDGET_INCOMPLETE"),
      "Complete budget has an incomplete warning",
    );
  }
  const categories = [
    "accommodation",
    "food",
    "activities",
    "transport",
    "contingency",
  ];
  const costs = categories.map((category) => breakdown[category]);
  assert.ok(
    Array.isArray(breakdown.items) && breakdown.items.length > 0,
    "Missing budget line items",
  );
  const ids = new Set();
  for (const item of breakdown.items) {
    assert.ok(
      typeof item.id === "string" && item.id && !ids.has(item.id),
      "Invalid or duplicate budget item ID",
    );
    ids.add(item.id);
    assert.ok(
      categories.includes(item.category),
      "Invalid budget item category",
    );
    if (item.amount === null) {
      assert.ok(
        partial && missing.includes(item.label),
        "Unknown price is not disclosed",
      );
    } else {
      assert.ok(
        Number.isFinite(item.amount) && item.amount >= 0,
        "Invalid budget item amount",
      );
    }
  }
  for (const category of categories) {
    const subtotal = breakdown.items
      .filter((item) => item.category === category)
      .reduce((sum, item) => sum + (item.amount ?? 0), 0);
    assert.ok(
      Math.abs(subtotal - breakdown[category]) <= 1,
      "Budget line items do not reconcile",
    );
  }
  const pricedSubtotal = breakdown.items
    .filter((item) => item.category !== "contingency")
    .reduce((sum, item) => sum + (item.amount ?? 0), 0);
  assert.ok(
    breakdown.contingency === 0 ||
      (pricedSubtotal > 0 &&
        Math.abs(breakdown.contingency - Math.round(pricedSubtotal * 0.1)) <=
          1),
    "Contingency is not based on priced items",
  );
  const validatePrice = (price) => {
    if (price?.amount === null) {
      assert.ok(partial, "Complete budget contains an unknown price");
    } else {
      assert.ok(
        Number.isFinite(price?.amount) && price.amount >= 0,
        "Invalid item price",
      );
    }
    if (price?.currency !== undefined)
      assert.equal(price.currency, plan.currency, "Wrong item currency");
  };
  assert.ok(
    costs.every((amount) => Number.isFinite(amount) && amount >= 0),
    "Invalid budget component",
  );
  assert.ok(
    Math.abs(
      costs.reduce((sum, amount) => sum + amount, 0) - plan.total_cost,
    ) <= 1 && Math.abs(breakdown.total - plan.total_cost) <= 1,
    "Budget components do not reconcile",
  );
  assert.ok(
    !plan.issues?.some((issue) => issue.severity === "error"),
    "Successful plan contains blocking issues",
  );
  const stops = [];
  const visited = new Set();
  let sightseeingVisits = 0;
  let repeatedVisits = 0;
  for (const [index, day] of plan.days.entries()) {
    assert.equal(day.day_number, index + 1, "Wrong day numbering");
    assert.match(day.date ?? "", /^\d{4}-\d{2}-\d{2}$/);
    if (request.flexible_month)
      assert.ok(
        day.date.startsWith(request.flexible_month),
        "Wrong travel month",
      );
    if (index)
      assert.equal(
        Date.parse(day.date) - Date.parse(plan.days[index - 1].date),
        86_400_000,
        "Dates are not consecutive",
      );
    assert.ok(
      day.city && !/^country-/i.test(day.city),
      "Country ID used as city",
    );
    const selected =
      day.destination_slug ??
      request.cities.find((id) => key(id) === key(day.city_slug ?? day.city));
    assert.ok(
      request.cities.includes(selected),
      "Day is outside selected destinations",
    );
    if (selected !== stops.at(-1)) stops.push(selected);
    const country = /^country-([a-z]{2})$/.exec(selected)?.[1]?.toUpperCase();
    const catalog = plan.city_catalog?.[day.city_slug];
    if (country)
      assert.equal(
        catalog?.country,
        country,
        "City country not verified by resolver/catalog",
      );
    let lastEnd = 0;
    for (const activity of day.activities ?? []) {
      const match = /^(\d{2}):(\d{2})$/.exec(activity.time ?? "");
      assert.ok(match, "Missing activity time");
      const start = Number(match[1]) * 60 + Number(match[2]);
      assert.ok(
        Number(match[1]) < 24 && Number(match[2]) < 60,
        "Invalid activity time",
      );
      assert.ok(
        Number.isFinite(activity.duration_minutes) &&
          activity.duration_minutes > 0,
        "Missing duration",
      );
      const end = start + activity.duration_minutes;
      const transitMeal =
        activity.kind === "meal" &&
        activity.during_transport === true &&
        day.activities.some((leg) => {
          if (!leg.main_transport || leg.kind !== "transfer") return false;
          const [hours, minutes] = (leg.time ?? "").split(":").map(Number);
          const departure = hours * 60 + minutes;
          return start >= departure && end <= departure + leg.duration_minutes;
        });
      if (transitMeal)
        assert.ok(
          !day.activities.some((other) => {
            if (other === activity || other.main_transport) return false;
            const [hours, minutes] = (other.time ?? "").split(":").map(Number);
            const otherStart = hours * 60 + minutes;
            return (
              start < otherStart + other.duration_minutes && end > otherStart
            );
          }),
          "Overlapping activities",
        );
      assert.ok(start >= lastEnd || transitMeal, "Overlapping activities");
      // A meal inside a main travel leg does not shorten the occupied travel window.
      lastEnd = Math.max(lastEnd, end);
      assert.ok(lastEnd <= 1440, "Activity extends beyond day");
      assert.ok(
        activity.name?.trim() && activity.description?.trim(),
        "Missing activity content",
      );
      validatePrice(activity.price);
      if (activity.price.amount === null) {
        assert.ok(activity.cost == null, "Unknown activity price was counted");
        const item = breakdown.items.find((item) => item.id === activity.id);
        if (item)
          assert.equal(item.amount, null, "Unknown activity price was counted");
      }
      if (activity.kind === "visit") {
        sightseeingVisits++;
        const venue = `${key(day.city)}:${key(activity.name)}`;
        if (visited.has(venue)) repeatedVisits++;
        visited.add(venue);
      }
    }
    const hasMainTravel = day.activities.some(
      (activity) => activity.main_transport,
    );
    if (index > 0 && index < request.num_days - 1 && !hasMainTravel) {
      assert.ok(
        day.activities.some((activity) => activity.kind === "visit"),
        "Full day has no sightseeing",
      );
      const meals = new Set(
        day.activities
          .filter((activity) => activity.kind === "meal")
          .map((activity) => activity.meal_slot),
      );
      assert.ok(
        ["breakfast", "lunch", "dinner"].every((meal) => meals.has(meal)),
        "Full day is missing meals",
      );
    }
  }
  if (repeatedVisits) {
    assert.ok(
      request.cities.length === 1
        ? request.num_days >= 10
        : request.num_days > 30,
      "Sightseeing repeated before the trip-length threshold",
    );
    assert.ok(
      repeatedVisits <= Math.floor(sightseeingVisits * 0.3),
      "Repeated sightseeing exceeds 30% of all sightseeing visits",
    );
  }
  assert.deepEqual(stops, request.cities, "Wrong destination order");
  const legs = plan.transport_summary ?? [];
  const origin = request.planning.journey.origin.label;
  assert.ok(
    key(legs[0]?.from).includes(key(origin)),
    "Missing outbound leg from origin",
  );
  const route = [
    origin,
    ...request.cities.map(
      (id) =>
        plan.days.find(
          (day) =>
            day.destination_slug === id || key(id) === key(day.city_slug),
        )?.city,
    ),
  ];
  if (request.planning.journey.return_to_origin) route.push(origin);
  else if (request.planning.journey.endpoint?.label)
    route.push(request.planning.journey.endpoint.label);
  for (let index = 1; index < route.length; index++) {
    assert.ok(
      legs.some(
        (leg) =>
          key(leg.from).includes(key(route[index - 1])) &&
          key(leg.to).includes(key(route[index])),
      ),
      "Missing main travel connection",
    );
  }
  for (const leg of legs) validatePrice(leg.price);
  for (const leg of legs) {
    const item = breakdown.items.find((item) => item.id === leg.id);
    if (leg.price.amount === null && item)
      assert.equal(item.amount, null, "Unknown transport price was counted");
  }
  if (request.planning.journey.return_to_origin)
    assert.ok(
      key(legs.at(-1)?.to).includes(key(origin)),
      "Missing return to origin",
    );
}

export function classifyCanaryResult(test, job, validationError) {
  if (job.status === "complete")
    return validationError ? "invalid_success" : "complete";
  if (
    test.allowConstraintFailure &&
    job.error_code === "PLANNING_BUDGET_UNSATISFIABLE" &&
    typeof job.error_params?.reason === "string"
  )
    return "constraint_rejected";
  return "failed";
}

export function hasModelComposedDetail(calls = []) {
  return calls.some(
    (call) =>
      call.operation === "detail" &&
      call.phase !== "supplement" &&
      call.provider &&
      call.model &&
      Number.isFinite(call.output_tokens) &&
      call.output_tokens > 0 &&
      (call.outcome === undefined || call.outcome === "received"),
  );
}

export async function runProductionCanary({
  base,
  commit,
  runId,
  mode = "compare",
  request = fetch,
  sleep = delay,
  output = "test-results/production-generation",
  testCases,
  expectedProvider,
}) {
  assert.ok(
    base && new URL(base).protocol === "https:",
    "HTTPS production API required",
  );
  assert.match(runId ?? "", /^[a-zA-Z0-9_-]{1,64}$/);
  assert.ok(
    ["compare", "candidate", "promoted"].includes(mode),
    "Unknown canary mode",
  );
  const health = await request(new URL("/health", base), {
    signal: AbortSignal.timeout(20_000),
  }).then((response) => response.json());
  assert.equal(health.deploy_commit, commit, "Production commit mismatch");
  assert.equal(
    health.planning_pipeline?.queue_bound,
    true,
    "Production Queue is not bound",
  );
  assert.equal(
    health.planning_pipeline?.v2_percent,
    mode === "promoted" ? 100 : 0,
    "Unexpected rollout percentage",
  );
  const session = await canarySession(base, { request });
  const cases = testCases ?? (await planningCanaryCases());
  const selectedCases = cases.filter((test) =>
    mode === "compare"
      ? test.compare !== false
      : mode === "candidate"
        ? test.candidate === true
        : test.promoted === true,
  );
  assert.ok(selectedCases.length > 0, "No production canary cases configured");
  const reports = [];
  await fs.mkdir(output, { recursive: true });
  const save = () =>
    fs.writeFile(
      `${output}/${mode}.json`,
      JSON.stringify(
        {
          commit,
          runId,
          mode,
          health,
          cases: reports,
          summary: summarize(reports),
        },
        null,
        2,
      ) + "\n",
    );
  try {
    // Candidate checks only forced V2; ordinary traffic remains on V1 until promotion.
    for (const pipeline of mode === "compare" ? [2, 1] : [2]) {
      for (const test of selectedCases) {
        const started = Date.now();
        const row = {
          case: test.id,
          pipeline,
          started_at: new Date().toISOString(),
          status: "failed",
          requests_submitted: 0,
        };
        reports.push(row);
        await save();
        try {
          const headers = {
            "Idempotency-Key": `${runId}-${mode}-${test.id}-v${pipeline}`,
            ...(mode !== "promoted"
              ? { "X-Planning-Pipeline": `v${pipeline}` }
              : {}),
          };
          // Only cache bypass differs from the immutable captured request fixture.
          const queued = await session.json("/api/itinerary/generate", {
            method: "POST",
            headers,
            body: JSON.stringify({ ...test.request, force_refresh: true }),
          });
          row.requests_submitted = 1;
          row.job_id = queued.job_id;
          assert.ok(row.job_id, "Missing job ID");
          await save();
          let job;
          let terminalAt;
          do {
            job = await session.json(`/api/itinerary/jobs/${row.job_id}`);
            if (["complete", "failed"].includes(job.status)) {
              row.error_code = job.error_code;
              row.error_params = job.error_params;
              terminalAt ??= Date.now();
              if (job.usage_recorded) break;
              assert.ok(
                Date.now() - terminalAt < 60_000,
                "Terminal job has no durable usage record; inference counts cannot be certified",
              );
            }
            assert.ok(
              Date.now() - started < (test.request.num_days > 30 ? 60 : 30) * 60_000,
              "Job exceeded its generation deadline",
            );
            await sleep(5_000);
          } while (true);
          Object.assign(row, {
            job_status: job.status,
            pipeline_actual: job.pipeline_version,
            provider: job.provider,
            model: job.model,
            calls: job.ai_usage?.length ?? 0,
            input_tokens: total(job.ai_usage, "input_tokens"),
            output_tokens: total(job.ai_usage, "output_tokens"),
            error_code: job.error_code,
            error_params: job.error_params,
          });
          assert.equal(
            job.pipeline_version,
            pipeline,
            "Job used the wrong pipeline",
          );
          if (expectedProvider)
            assert.equal(
              job.provider,
              expectedProvider,
              "Job used the wrong AI provider",
            );
          if (pipeline === 2) {
            const usage = job.ai_usage ?? [];
            assert.ok(
              usage.length <= Math.max(21, 2 * test.request.num_days + 10),
              "Unexpected V2 provider dispatches",
            );
            if (job.status === "complete")
              assert.ok(
                hasModelComposedDetail(usage),
                "V2 success has no model-composed itinerary detail",
              );
          }
          let validationError;
          if (job.status === "complete") {
            const result = await session.json(
              `/api/itinerary/${job.itinerary_id}`,
            );
            const plan = result.itineraries?.[0];
            Object.assign(row, {
              budget_complete: plan?.budget_breakdown?.complete,
              priced_subtotal: plan?.total_cost,
              missing_price_count:
                plan?.budget_breakdown?.missing_items?.length ?? 0,
            });
            try {
              validateCanaryPlan(plan, test.request);
            } catch (error) {
              validationError = error.message;
            }
            await fs.writeFile(
              `${output}/${mode}-${test.id}-v${pipeline}.json`,
              JSON.stringify({ job, plan, validationError }, null, 2) + "\n",
            );
          }
          row.status = classifyCanaryResult(test, job, validationError);
          if (validationError) row.validation_error = validationError;
        } catch (error) {
          row.error = error.message;
        }
        row.duration_ms = Date.now() - started;
        await save();
        console.log(JSON.stringify(row));
        assert.ok(
          pipeline !== 2 ||
            ["complete", "constraint_rejected"].includes(row.status),
          "V2 production gate failed; stop before spending more model calls. Rollout remains blocked.",
        );
        assert.ok(
          ![
            "AI_QUOTA_EXHAUSTED",
            "AI_AUTH_INVALID",
            "AI_PROVIDER_CONFIGURATION_INVALID",
          ].includes(row.error_code),
          "Provider cannot serve further canary requests; stop without spending more calls",
        );
      }
    }
    const v2 = reports.filter((row) => row.pipeline === 2);
    assert.ok(
      v2.length === selectedCases.length &&
        v2.every((row) =>
          ["complete", "constraint_rejected"].includes(row.status),
        ),
      "V2 production gate failed; see report. Rollout must remain blocked.",
    );
    return reports;
  } finally {
    await save();
  }
}

const total = (calls = [], field) =>
  calls.some((call) => call.model !== "canary-simulated-quota") &&
  calls
    .filter((call) => call.model !== "canary-simulated-quota")
    .every((call) => Number.isFinite(call[field]))
    ? calls
        .filter((call) => call.model !== "canary-simulated-quota")
        .reduce((sum, call) => sum + call[field], 0)
    : null;
export function summarize(rows) {
  return Object.fromEntries(
    [1, 2].map((pipeline) => {
      const selected = rows.filter((row) => row.pipeline === pipeline);
      return [
        `v${pipeline}`,
        {
          attempted: selected.length,
          complete: selected.filter((row) => row.status === "complete").length,
          constraints: selected.filter(
            (row) => row.status === "constraint_rejected",
          ).length,
          failed: selected.filter(
            (row) => !["complete", "constraint_rejected"].includes(row.status),
          ).length,
          duration_ms: selected.reduce(
            (sum, row) => sum + (row.duration_ms ?? 0),
            0,
          ),
          calls: selected.reduce((sum, row) => sum + (row.calls ?? 0), 0),
        },
      ];
    }),
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.env.PLANNING_CANARY_DEDICATED_QUOTA !== "true")
    throw new Error(
      "Live generation canary requires an isolated provider quota; automated production tests must use mocks.",
    );
  await runProductionCanary({
    base: process.env.API_BASE_URL,
    commit: process.env.EXPECTED_DEPLOY_COMMIT,
    runId: process.env.PLANNING_CANARY_RUN_ID,
    mode: process.env.PLANNING_CANARY_MODE ?? "compare",
  });
}
