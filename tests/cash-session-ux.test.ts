// tests/cash-session-ux.test.ts — кассын ээлжийн UI/UX: хугацааны нэгтгэл, сүүлд хаасан ээлж, хаах цонхны дүрэм.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";

process.env.DATABASE_URL ??= "postgresql://unused/unused";
process.env.SESSION_SECRET ??= "unit-test-placeholder-secret-value-not-real-00";

const src = (rel: string) => readFile(new URL(`../${rel}`, import.meta.url), "utf8").then((s) => s.replace(/\r\n/g, "\n"));

type Call = { model: string; op: string; args: Record<string, unknown> };
const calls: Call[] = [];
let lastClosedRows: unknown[] = [];

// Fake prisma, installed before lib/prisma is first imported (each test file runs in its own process).
const D = (n: number) => ({ toString: () => String(n) });
(globalThis as unknown as { prisma: unknown }).prisma = {
  cashSession: {
    count: async (args: Record<string, unknown>) => {
      calls.push({ model: "cashSession", op: "count", args });
      return JSON.stringify(args).includes('"closedAt":null') ? 1 : 7;
    },
    aggregate: async (args: Record<string, unknown>) => {
      calls.push({ model: "cashSession", op: "aggregate", args });
      const lt = JSON.stringify(args).includes('"lt":0');
      return lt ? { _sum: { difference: D(-45000) }, _count: { _all: 3 } } : { _sum: { difference: D(5000) }, _count: { _all: 1 } };
    },
    findMany: async (args: Record<string, unknown>) => {
      calls.push({ model: "cashSession", op: "findMany", args });
      return lastClosedRows;
    },
  },
  cashTransaction: {
    groupBy: async (args: Record<string, unknown>) => {
      calls.push({ model: "cashTransaction", op: "groupBy", args });
      return [
        { direction: "INCOME", _sum: { amount: D(1250000) } },
        { direction: "EXPENSE", _sum: { amount: D(80000) } },
      ];
    },
  },
};

const OWNER = { id: "u1", tenantId: "t1", isOwner: true } as never;
const BRANCH_STAFF = { id: "u2", tenantId: "t1", isOwner: false, branchId: "b1", role: { permissions: ["cash.manage"] } } as never;

test("getSessionPeriodSummary: counts, all-method flows of non-voided entries, shortage as a positive amount", async () => {
  const { getSessionPeriodSummary } = await import("../lib/cash/session");
  calls.length = 0;
  const s = await getSessionPeriodSummary({ actor: OWNER, filters: { from: "2026-12-01", to: "2026-12-11", branchId: "b2" } });
  assert.deepEqual(
    { ...s },
    {
      sessionCount: 7,
      openCount: 1,
      closedCount: 6,
      income: "1250000",
      expense: "80000",
      net: "1170000",
      discrepancyCount: 4,
      shortageCount: 3,
      shortage: "45000",
      overageCount: 1,
      overage: "5000",
    },
  );
  const flows = calls.find((c) => c.op === "groupBy")!;
  const where = flows.args.where as Record<string, unknown>;
  assert.equal(where.tenantId, "t1");
  assert.equal(where.voidedAt, null, "voided entries never counted");
  const sessionWhere = (where.session as { is: Record<string, unknown> }).is;
  assert.equal(sessionWhere.branchId, "b2");
  assert.ok(sessionWhere.openedAt, "date filter applies to the session's openedAt, like the list");
});

test("getSessionPeriodSummary: a branch-bound user is pinned to their branch whatever ?branchId says", async () => {
  const { getSessionPeriodSummary } = await import("../lib/cash/session");
  calls.length = 0;
  await getSessionPeriodSummary({ actor: BRANCH_STAFF, filters: { branchId: "other" } });
  for (const c of calls.filter((x) => x.model === "cashSession")) assert.match(JSON.stringify(c.args), /"branchId":"b1"/);
  assert.doesNotMatch(JSON.stringify(calls), /"other"/);
});

test("getLastClosedSessions: latest closed per branch, scope-limited, serialized for the open dialog", async () => {
  const { getLastClosedSessions } = await import("../lib/cash/session");
  lastClosedRows = [
    { id: "s9", branchId: "b1", closedAt: new Date("2026-12-10T10:30:00Z"), countedCash: D(150000), difference: D(-2000), closedBy: { id: "u3", firstName: "Дорж", lastName: "Б" } },
  ];
  calls.length = 0;
  const map = await getLastClosedSessions({ actor: OWNER, branchIds: ["b1", "b2"] });
  assert.deepEqual(map.get("b1"), { id: "s9", closedAt: "2026-12-10T10:30:00.000Z", closedBy: { id: "u3", name: "Дорж Б" }, countedCash: "150000", difference: "-2000" });
  assert.equal(map.get("b2"), undefined);
  const args = calls[0].args as { where: Record<string, unknown>; distinct: string[] };
  assert.deepEqual(args.distinct, ["branchId"]);
  assert.deepEqual(args.where.closedAt, { not: null });

  calls.length = 0;
  await getLastClosedSessions({ actor: BRANCH_STAFF, branchIds: ["b1", "b2"] });
  assert.deepEqual((calls[0].args as { where: { branchId: { in: string[] } } }).where.branchId, { in: ["b1"] });
  calls.length = 0;
  const none = await getLastClosedSessions({ actor: BRANCH_STAFF, branchIds: ["b2"] });
  assert.equal(none.size, 0);
  assert.equal(calls.length, 0, "out-of-scope branches never reach the database");
});

test("summary + last-closed need cash.manage", async () => {
  const { getSessionPeriodSummary, getLastClosedSessions } = await import("../lib/cash/session");
  const nobody = { id: "u9", tenantId: "t1", isOwner: false, branchId: "b1", role: { permissions: ["orders.view"] } } as never;
  await assert.rejects(getSessionPeriodSummary({ actor: nobody }));
  await assert.rejects(getLastClosedSessions({ actor: nobody, branchIds: ["b1"] }));
});

test("denominationLine: compact breakdown appended to the close note", async () => {
  const { denominationLine, MNT_DENOMINATIONS } = await import("../app/dashboard/cash/sessions/session-dialogs");
  assert.equal(MNT_DENOMINATIONS[0], 20000);
  assert.equal(denominationLine({}, 0), "");
  assert.equal(denominationLine({ 20000: 5, 1000: 3 }, 0), "Дэвсгэрт: 20000×5, 1000×3");
  assert.equal(denominationLine({ 500: 2 }, 35000), "Дэвсгэрт: 500×2; задгай 350");
  assert.equal(denominationLine({}, 12000), "Дэвсгэрт: задгай 120");
});

test("close dialog: Enter on the count step never closes; a difference requires a note; review step before the danger submit", async () => {
  const s = await src("app/dashboard/cash/sessions/session-dialogs.tsx");
  const handler = s.slice(s.indexOf("function handleSubmit"), s.indexOf("const panel ="));
  assert.match(handler, /if \(step === "count"\) \{\s*e\.preventDefault\(\);/);
  assert.ok(handler.indexOf("e.preventDefault()") < handler.indexOf("onSubmit(e)"));
  assert.match(s, /const noteMissing = anyDiff && note\.trim\(\)\.length === 0;/);
  assert.match(s, /const canReview = countedCents != null && !methodInvalid && !noteMissing && !noteTooLong;/);
  // The posted fields stay mounted across both steps.
  for (const name of ["sessionId", "countedCash", "methodCounts", "note"]) assert.match(s, new RegExp(`type="hidden" name="${name}"`));
  // Open: a mismatch with the carried-over count needs a reason.
  assert.match(s, /const noteMissing = mismatch != null && note\.trim\(\)\.length === 0;/);
});

test("API: list returns the period summary; current returns the previous closed session", async () => {
  const list = await src("app/api/v1/cash/sessions/route.ts");
  assert.match(list, /getSessionPeriodSummary\(\{ actor: auth\.user, scope: scopeResult\.branchId, filters \}\)/);
  assert.match(list, /summary \}\);/);
  const current = await src("app/api/v1/cash/sessions/current/route.ts");
  assert.match(current, /getLastClosedSessions\(\{ actor: auth\.user, scope: scopeResult\.branchId, branchIds: \[branchId\] \}\)/);
  assert.match(current, /previous: last\.get\(branchId\) \?\? null/);
});
