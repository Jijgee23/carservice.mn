// tests/branch-payment-methods.test.ts — Төлбөрийн арга салбараар (per-branch opt-out).
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";

process.env.DATABASE_URL ??= "postgresql://unused/unused";
process.env.SESSION_SECRET ??= "unit-test-placeholder-secret-value-not-real-00";

const src = (rel: string) => readFile(new URL(`../${rel}`, import.meta.url), "utf8").then((s) => s.replace(/\r\n/g, "\n"));
const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;

type Row = { id: string; tenantId: string; type: "CASH" | "BANK_ACCOUNT" | "POS"; name: string; isTest: boolean; isActive: boolean; legacyCode: string | null };
type Off = { tenantId: string; branchId: string; paymentAccountId: string };

const rows: Row[] = [
  { id: "a1", tenantId: "t1", type: "BANK_ACCOUNT", name: "Хаан банк", isTest: false, isActive: true, legacyCode: "KHAN" },
  { id: "p1", tenantId: "t1", type: "POS", name: "Голомт POS", isTest: false, isActive: true, legacyCode: null },
  { id: "c1", tenantId: "t1", type: "CASH", name: "Бэлэн", isTest: false, isActive: true, legacyCode: null },
];

function db(off: Off[], withOffReader = true) {
  return {
    paymentAccount: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        rows.find((r) =>
          r.tenantId === where.tenantId &&
          (where.id === undefined || r.id === where.id) &&
          (where.legacyCode === undefined || r.legacyCode === where.legacyCode) &&
          (where.type === undefined || r.type === where.type)) ?? null,
    },
    ...(withOffReader
      ? {
          branchDisabledPaymentAccount: {
            findFirst: async ({ where }: { where: Off }) =>
              off.find((o) => o.tenantId === where.tenantId && o.branchId === where.branchId && o.paymentAccountId === where.paymentAccountId) ?? null,
          },
        }
      : {}),
  };
}

test("resolvePaymentAccount: no branchId keeps the tenant-wide behaviour", async () => {
  const { resolvePaymentAccount } = await import("../lib/payment-accounts");
  const off = [{ tenantId: "t1", branchId: "b1", paymentAccountId: "a1" }];
  assert.equal((await resolvePaymentAccount(db(off) as never, "t1", "BANK_TRANSFER", "a1"))?.id, "a1");
});

test("resolvePaymentAccount: an account turned off for the branch is rejected there, allowed elsewhere", async () => {
  const { resolvePaymentAccount } = await import("../lib/payment-accounts");
  const off = [{ tenantId: "t1", branchId: "b1", paymentAccountId: "a1" }, { tenantId: "t1", branchId: "b1", paymentAccountId: "p1" }];
  await assert.rejects(resolvePaymentAccount(db(off) as never, "t1", "BANK_TRANSFER", "a1", "b1"), code("PAYMENT_BANK_BRANCH_DISABLED"));
  await assert.rejects(resolvePaymentAccount(db(off) as never, "t1", "CARD", "p1", "b1"), code("PAYMENT_BANK_BRANCH_DISABLED"));
  // Legacy bank code resolves to the same row, so it is blocked too.
  await assert.rejects(resolvePaymentAccount(db(off) as never, "t1", "BANK_TRANSFER", "KHAN", "b1"), code("PAYMENT_BANK_BRANCH_DISABLED"));
  assert.equal((await resolvePaymentAccount(db(off) as never, "t1", "BANK_TRANSFER", "a1", "b2"))?.id, "a1");
  assert.equal((await resolvePaymentAccount(db(off) as never, "t1", "CARD", "p1", "b2"))?.id, "p1");
});

test("resolvePaymentAccount: CASH, QPAY, OTHER are never blocked per branch", async () => {
  const { resolvePaymentAccount } = await import("../lib/payment-accounts");
  const off = [{ tenantId: "t1", branchId: "b1", paymentAccountId: "c1" }];
  assert.equal((await resolvePaymentAccount(db(off) as never, "t1", "CASH", "c1", "b1"))?.id, "c1");
  assert.equal(await resolvePaymentAccount(db(off) as never, "t1", "CASH", "", "b1"), null);
  assert.equal(await resolvePaymentAccount(db(off) as never, "t1", "QPAY", "", "b1"), null);
  assert.equal(await resolvePaymentAccount(db(off) as never, "t1", "OTHER", "", "b1"), null);
});

test("resolvePaymentAccount: a branchId without the opt-out reader fails loudly instead of skipping the check", async () => {
  const { resolvePaymentAccount } = await import("../lib/payment-accounts");
  await assert.rejects(resolvePaymentAccount(db([], false) as never, "t1", "BANK_TRANSFER", "a1", "b1"), /reader missing/);
});

test("accountsForBranch filters by the chosen branch only", async () => {
  const { accountsForBranch } = await import("../lib/payment-accounts");
  const list = [{ id: "a1", disabledBranchIds: ["b1"] }, { id: "p1", disabledBranchIds: [] }, { id: "c1" }];
  assert.deepEqual(accountsForBranch(list, "b1").map((a) => a.id), ["p1", "c1"]);
  assert.deepEqual(accountsForBranch(list, "b2").map((a) => a.id), ["a1", "p1", "c1"]);
  assert.deepEqual(accountsForBranch(list, null).map((a) => a.id), ["a1", "p1", "c1"]);
});

test("validateBranchPaymentInput: shape, dedupe, optional qpayDisabled", async () => {
  const { validateBranchPaymentInput } = await import("../lib/branch-payment-methods");
  assert.deepEqual(validateBranchPaymentInput({ disabledAccountIds: ["a1", "a1", "p1"] }), { disabledAccountIds: ["a1", "p1"], qpayDisabled: undefined });
  assert.deepEqual(validateBranchPaymentInput({ disabledAccountIds: [], qpayDisabled: true }), { disabledAccountIds: [], qpayDisabled: true });
  for (const bad of [null, [], {}, { disabledAccountIds: "a1" }, { disabledAccountIds: [1] }, { disabledAccountIds: ["a b"] }, { disabledAccountIds: [], qpayDisabled: "yes" }]) {
    assert.throws(() => validateBranchPaymentInput(bad), code("PAYMENT_ACCOUNT_INVALID"), JSON.stringify(bad));
  }
});

test("write paths pass the branch into resolvePaymentAccount", async () => {
  assert.match(await src("lib/cash/ledger.ts"), /resolvePaymentAccount\(tx, tenantId, method, input\.bank, branchId\)/);
  assert.match(await src("lib/cash/settlement.ts"), /resolvePaymentAccount\(tx, tenantId, input\.method, input\.bankInput, input\.branchId\)/);
  const orders = await src("lib/orders/order-payment-commands.ts");
  assert.match(orders, /resolvePaymentAccount\(tx, tenantId, method, bank, branchId\)/);
  // Both the provider pre-step validate and the authoritative in-tx resolve use the order's branch.
  assert.equal(orders.match(/resolveAccountOrThrow\(tx, input\.actor\.tenantId, input\.method, input\.bank, order\.branchId\)/g)?.length, 2);
});

test("QPay invoice creation checks the branch switch before the provider cancel and inside the tx", async () => {
  const s = await src("lib/orders/order-payment-commands.ts");
  const body = s.slice(s.indexOf("export async function createOrderQPayInvoiceCommand"));
  const fn = body.slice(0, body.indexOf("\nexport "));
  assert.equal(fn.match(/assertBranchQPayAllowed\(tx, input\.actor\.tenantId, order\.branchId\)/g)?.length, 2);
  assert.match(s, /QPAY_BRANCH_DISABLED/);
});

test("pickers load branch-aware accounts", async () => {
  assert.match(await src("app/dashboard/orders/[id]/page.tsx"), /listPickerAccounts\(user\.tenantId, order\?\.branchId\)/);
  assert.match(await src("app/_actions/order-quick-context.ts"), /listPickerAccounts\(user\.tenantId, order\.branchId\)/);
  for (const f of ["app/dashboard/cash/cash-entry-dialog.tsx", "app/dashboard/orders/postpaid/settle-dialog.tsx"]) {
    assert.match(await src(f), /accountsForBranch\(allBanks, branchId\)/, f);
  }
  assert.match(await src("app/api/v1/orders/[id]/qpay/route.ts"), /isQPayEnabledForBranch\(auth\.user\.tenantId, order\.branchId\)/);
  assert.match(await src("app/api/v1/banks/route.ts"), /listPickerAccounts\(tenantId, branchId\)/);
});

test("schema + migration: opt-out table with cascades and RLS, Branch.qpayDisabled default false", async () => {
  const schema = await src("prisma/schema.prisma");
  const block = schema.slice(schema.indexOf("model BranchDisabledPaymentAccount {"));
  const model = block.slice(0, block.indexOf("\n}\n"));
  assert.match(model, /@@id\(\[branchId, paymentAccountId\]\)/);
  assert.equal(model.match(/onDelete: Cascade/g)?.length, 3);
  assert.match(schema, /qpayDisabled\s+Boolean\s+@default\(false\)/);
  const sql = await src("prisma/migrations/20261211100000_branch_payment_methods/migration.sql");
  assert.match(sql, /ADD COLUMN "qpayDisabled" BOOLEAN NOT NULL DEFAULT false/);
  assert.match(sql, /CREATE TABLE "BranchDisabledPaymentAccount"/);
  assert.match(sql, /ALTER TABLE "BranchDisabledPaymentAccount" ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /ALTER TABLE "BranchDisabledPaymentAccount" FORCE ROW LEVEL SECURITY;/);
  assert.match(sql, /CREATE POLICY tenant_isolation ON "BranchDisabledPaymentAccount"/);
  assert.doesNotMatch(sql, /DROP |DELETE FROM|UPDATE "/i);
});
