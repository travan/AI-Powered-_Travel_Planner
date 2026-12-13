import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { CloudflareAIProvider } from "../packages/ai/src/providers/cloudflare.ts";
import { generationInput } from "../apps/server/src/modules/itinerary/generation/generation-input.ts";
import { assessRepeatedVisits } from "../apps/server/src/modules/itinerary/generation/distinct-visits.ts";
import { planningCanaryCases } from "./planning-canary-cases.mjs";

const usage = `pnpm --dir apps/server exec tsx ../../scripts/compare-workers-ai.mts [--case short-da-nang | --input /absolute/request.json] [--baseline model-id] [--candidate model-id] [--out /absolute/directory]
Uses SANDBOX_CLOUDFLARE_ACCOUNT, SANDBOX_CLOUDFLARE_AI_TOKEN and PLANNING_CANARY_DEDICATED_QUOTA=true. Both models receive identical synthetic input and an empty catalog. Outputs private JSON files for inspection.`;

export function sandboxBinding(env: NodeJS.ProcessEnv, send = fetch) {
  const account = env.SANDBOX_CLOUDFLARE_ACCOUNT;
  const token = env.SANDBOX_CLOUDFLARE_AI_TOKEN;
  if (
    env.PLANNING_CANARY_DEDICATED_QUOTA !== "true" ||
    !account ||
    !/^[0-9a-f]{32}$/i.test(account) ||
    !token?.trim()
  ) {
    throw new Error(
      "A separately billed sandbox account and token are required. See --help.",
    );
  }
  return {
    async run(model: string, input: Record<string, unknown>) {
      if (!/^@(?:cf|hf)\/[\w.-]+\/[\w.-]+$/.test(model))
        throw new Error("Invalid Workers AI model ID");
      const response = await send(
        `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(120_000),
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(input),
        },
      );
      if (!response.ok) throw new Error(`Workers AI HTTP ${response.status}`);
      const body = await response.json();
      if (!body.success || !body.result)
        throw new Error("Workers AI returned an unsuccessful response");
      return body.result;
    },
  };
}

// Workers AI public model pages, USD per million tokens, checked 2026-12-08.
const prices: Record<
  string,
  { input: number; output: number; cached?: number }
> = {
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": { input: 0.293, output: 2.253 },
  "@cf/qwen/qwen3.8-27b": { input: 0.45, output: 3.2, cached: 0.05 },
};

export function estimate(
  model: string,
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  },
) {
  const rates = prices[model];
  const input = usage?.prompt_tokens;
  const output = usage?.completion_tokens;
  const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0;
  if (
    !rates ||
    input == null ||
    output == null ||
    ![input, output, cached].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    cached > input
  )
    return null;
  return (
    ((input - cached) * rates.input +
      cached * (rates.cached ?? rates.input) +
      output * rates.output) /
    1e6
  );
}

export async function sample(
  model: string,
  binding: ReturnType<typeof sandboxBinding>,
  input: ReturnType<typeof generationInput>,
) {
  const started = Date.now();
  const estimates: (number | null)[] = [];
  const provider = new CloudflareAIProvider(
    {
      async run(id, payload) {
        const index = estimates.push(null) - 1;
        const result = await binding.run(id, payload);
        estimates[index] = estimate(id, result?.usage);
        return result;
      },
    },
    model,
  );
  let itinerary;
  let error;
  let visits;
  try {
    const overview = await provider.generateOverview(input, []);
    itinerary = await provider.generateDetail(input, overview, []);
    if (itinerary.days?.length !== input.num_days)
      throw new Error("Unexpected itinerary day count");
    if (
      !itinerary.days.every(
        (day) => Array.isArray(day.activities) && day.activities.length,
      )
    )
      throw new Error("Empty itinerary day");
    visits = assessRepeatedVisits(itinerary.days, {
      totalDays: input.num_days,
      destinationCount: new Set(input.cities).size,
    });
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Generation failed";
  }
  const calls = provider.getUsage();
  const cost = (items: (number | null)[]) =>
    items.every((n) => n !== null)
      ? items.reduce<number>((sum, n) => sum + (n ?? 0), 0)
      : null;
  const repairCosts = estimates.filter((_, i) =>
    calls[i]?.phase?.includes("repair"),
  );
  const estimatedUsd = estimates.length ? cost(estimates) : null;
  return {
    summary: {
      model,
      estimatedUsd,
      estimatedUsdPerCompletedPlan: !error ? estimatedUsd : null,
      repairCalls: repairCosts.length,
      estimatedRepairUsd: cost(repairCosts),
      unmeteredCalls: estimates.filter((v) => v === null).length,
      inputTokens:
        calls.length && calls.every((c) => c.input_tokens != null)
          ? calls.reduce((n, c) => n + c.input_tokens!, 0)
          : null,
      outputTokens:
        calls.length && calls.every((c) => c.output_tokens != null)
          ? calls.reduce((n, c) => n + c.output_tokens!, 0)
          : null,
      completed: !error,
      error,
      days: itinerary?.days?.length ?? null,
      visits: visits?.totalVisits ?? null,
      uniqueVisits: visits ? visits.totalVisits - visits.repeatCount : null,
      repeatVisits: visits?.repeatCount ?? null,
      durationMs: Date.now() - started,
      calls: calls.length,
      totalTokens:
        calls.length && calls.every((c) => c.total_tokens != null)
          ? calls.reduce((n, c) => n + c.total_tokens!, 0)
          : null,
    },
    itinerary,
    calls,
    estimatedUsdByCall: estimates,
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      case: { type: "string" },
      input: { type: "string" },
      out: { type: "string" },
      baseline: {
        type: "string",
        default: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      },
      candidate: { type: "string", default: "@cf/qwen/qwen3.8-27b" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return console.log(usage);
  if (values.case && values.input)
    throw new Error("Choose either --case or --input");
  if (values.baseline === values.candidate)
    throw new Error("Choose two distinct models");
  const binding = sandboxBinding(process.env);
  const selected = values.input
    ? JSON.parse(await readFile(values.input, "utf8"))
    : (await planningCanaryCases()).find(
        (c) => c.id === (values.case ?? "short-da-nang"),
      )?.request;
  if (!selected) throw new Error("Unknown planning case");
  const input = generationInput(selected);
  const parent = resolve(values.out ?? tmpdir());
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const directory = await mkdtemp(join(parent, "workers-ai-comparison-"));
  const save = (name: string, data: unknown) =>
    writeFile(join(directory, name), JSON.stringify(data, null, 2), {
      mode: 0o600,
    });
  await save("request.json", input);
  const rows = [];
  for (const [label, model] of [
    ["baseline", values.baseline!],
    ["candidate", values.candidate!],
  ] as const) {
    const result = await sample(model, binding, structuredClone(input));
    await save(`${label}.json`, result);
    rows.push(result.summary);
  }
  await save("summary.json", rows);
  console.table(rows);
  console.log(directory);
  if (rows.some((row) => !row.completed)) process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
