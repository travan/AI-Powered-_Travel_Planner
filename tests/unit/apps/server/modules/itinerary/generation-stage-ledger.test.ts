import { describe, expect, it, vi } from "vitest";
import { GenerationStore } from "../../../../../../apps/server/src/modules/itinerary/generation/generation.store";

function stageDatabase() {
  const rows = new Map<
    string,
    {
      state: string;
      fingerprint: string;
      response: unknown;
      error_code: string | null;
    }
  >();
  let occupied = false;
  let failResponseWrite = false;
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.startsWith("update itinerary_jobs set locked_until"))
      return {
        rows: [{ deadline_at: new Date(Date.now() + 120_000).toISOString() }],
      };
    if (sql.includes("select state,fingerprint,response,error_code"))
      return {
        rows: rows.has(String(params[1])) ? [rows.get(String(params[1]))] : [],
      };
    if (sql.includes("with free as")) {
      if (occupied) return { rows: [] };
      occupied = true;
      return { rows: [{ id: 1 }] };
    }
    if (sql.includes("insert into planning_generation_ai_stages")) {
      const stage = String(params[1]);
      if (rows.has(stage)) return { rows: [] };
      rows.set(stage, {
        state: "calling",
        fingerprint: String(params[2]),
        response: null,
        error_code: null,
      });
      return { rows: [{ stage }] };
    }
    if (sql.includes("set token=null")) {
      occupied = false;
      return { rows: [] };
    }
    if (sql.includes("state='received',response=$3")) {
      if (failResponseWrite)
        throw new Error("Lost database write after model output");
      const row = rows.get(String(params[1]))!;
      rows.set(String(params[1]), {
        ...row,
        state: "received",
        response: params[2],
      });
      return { rows: [{ stage: params[1] }] };
    }
    if (sql.includes("set state=$3,error_code=$4")) {
      const row = rows.get(String(params[1]))!;
      rows.set(String(params[1]), {
        ...row,
        state: String(params[2]),
        error_code: String(params[3]),
      });
      return { rows: [] };
    }
    throw new Error(`Unexpected query: ${sql}`);
  });
  return {
    sql: { query },
    rows,
    failResponseWrite: () => {
      failResponseWrite = true;
    },
  };
}

describe("V2 stage dispatch ledger", () => {
  const args = {
    generationId: "generation",
    jobId: "job",
    claimToken: "claim",
    stage: "detail/001",
    requestFingerprint: "fingerprint",
  };

  it("reuses a received subcall without another model dispatch", async () => {
    const db = stageDatabase();
    const store = new GenerationStore({} as never, db.sql);
    const work = vi.fn(async () => ({ days: [1] }));
    expect(await store.runStage({ ...args, work })).toEqual({ days: [1] });
    expect(await store.runStage({ ...args, work })).toEqual({ days: [1] });
    expect(work).toHaveBeenCalledOnce();
    await expect(
      store.runStage({ ...args, requestFingerprint: "changed", work }),
    ).rejects.toMatchObject({ response: { code: "AI_RESULT_UNKNOWN" } });
    expect(work).toHaveBeenCalledOnce();
  });

  it("does not replay a call whose response write was lost", async () => {
    const db = stageDatabase();
    db.failResponseWrite();
    const store = new GenerationStore({} as never, db.sql);
    const work = vi.fn(async () => ({ paid: true }));
    await expect(store.runStage({ ...args, work })).rejects.toMatchObject({
      response: { code: "AI_RESULT_UNKNOWN" },
    });
    await expect(store.runStage({ ...args, work })).rejects.toMatchObject({
      response: { code: "AI_RESULT_UNKNOWN" },
    });
    expect(work).toHaveBeenCalledOnce();
    expect(db.rows.get(args.stage)?.state).toBe("unknown");
  });
});
