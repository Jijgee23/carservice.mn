// tests/order-refunds.test.ts — захиалгын төлбөрийн буцаалт (OrderRefund).
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";

process.env.DATABASE_URL ??= "postgresql://unused/unused";
process.env.SESSION_SECRET ??= "unit-test-placeholder-secret-value-not-real-00";

const src = (rel: string) => readFile(new URL(`../${rel}`, import.meta.url), "utf8").then((s) => s.replace(/\r\n/g, "\n"));
const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;

type Row = Record<string, unknown> & { id: string };

const OWNER = { id: "u1", tenantId: "t1", isOwner: true } as never;
const CASHIER = { id: "u2", tenantId: "t1", isOwner: false, role: { permissions: ["payments.view", "payments.create", "orders.view", "orders.edit"] } } as never;

/** Fake booking client (no DB): one order with PAID payments, an open (or closed) register, accounts, refunds, ledger. */
async function setup(opts: { paid?: number[]; sessionOpen?: boolean; disabledForBranch?: string[] } = {}) {
  const { Prisma } = await import("../app/generated/prisma/client");
  const D = (n: number | string) => new Prisma.Decimal(n);
  const order = { id: "o1", number: "ZS-1", branchId: "b1", customerId: "c1", tenantId: "t1" };
  const pays = (opts.paid ?? [100000]).map((a, i) => ({ id: `p${i}`, amount: D(a), status: "PAID", paidAt: new Date() }));
  const sessions: Row[] = [{ id: "s-open", closedAt: opts.sessionOpen === false ? new Date() : null }];
  const accounts = [
    { id: "acct-bank", tenantId: "t1", type: "BANK_ACCOUNT", name: "Хаан банк", isTest: false, isActive: true, legacyCode: null },
    { id: "acct-pos", tenantId: "t1", type: "POS", name: "Голомт POS", isTest: false, isActive: true, legacyCode: null },
  ];
  const refunds: Row[] = [];
  const entries: Row[] = [];
  const audits: Row[] = [];
  const user = { id: "u1", firstName: "Бат", lastName: "Д" };
  const withRels = (r: Row) => ({ ...r, bankAccount: accounts.find((a) => a.id === r.bankId) ?? null, createdBy: user, voidedBy: r.voidedById ? user : null });
  const tx = {
    $executeRaw: async () => 0,
    // Order row lock and the «касс заавал» lookup share $queryRaw.
    $queryRaw: async () => [{ id: "o1", required: true }],
    serviceOrder: { findFirst: async () => order },
    cashSession: { findFirst: async () => sessions.find((s) => s.closedAt == null) ?? null },
    orderPayment: { findMany: async () => pays.filter((p) => p.status === "PAID") },
    paymentAccount: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        accounts.find((a) => a.tenantId === where.tenantId && (where.id === undefined || a.id === where.id) && (where.type === undefined || a.type === where.type) && (where.legacyCode === undefined || a.legacyCode === where.legacyCode)) ?? null,
    },
    branchDisabledPaymentAccount: {
      findFirst: async ({ where }: { where: { paymentAccountId: string } }) => ((opts.disabledForBranch ?? []).includes(where.paymentAccountId) ? { branchId: "b1" } : null),
    },
    cashTransactionType: { findFirst: async ({ where }: { where: { systemKey: string } }) => ({ id: `type-${where.systemKey}` }) },
    cashTransaction: {
      create: async ({ data }: { data: Row }) => { const e = { voidedAt: null, ...data, id: `e${entries.length + 1}` } as Row; entries.push(e); return { id: e.id }; },
      // closedSessionEntryWhere(...) → only entries whose session is closed match.
      findFirst: async ({ where }: { where: { id?: string; session?: unknown } }) =>
        entries.find((e) => (!where.id || e.id === where.id) && (!where.session || sessions.some((s) => s.id === e.sessionId && s.closedAt))) ?? null,
      updateMany: async ({ where, data }: { where: { id: string }; data: Row }) => { const e = entries.find((x) => x.id === where.id && !x.voidedAt); if (e) Object.assign(e, data); return { count: e ? 1 : 0 }; },
    },
    orderRefund: {
      aggregate: async () => ({ _sum: { amount: refunds.filter((r) => !r.voidedAt).reduce<InstanceType<typeof Prisma.Decimal> | null>((s, r) => (s ?? D(0)).plus(r.amount as never), null) } }),
      create: async ({ data }: { data: Row }) => { const r = { createdAt: new Date(), voidedAt: null, voidedById: null, ...data, id: `r${refunds.length + 1}` } as Row; refunds.push(r); return withRels(r); },
      findFirst: async ({ where }: { where: { id: string } }) => refunds.find((r) => r.id === where.id && !r.voidedAt) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Row }) => { const r = refunds.find((x) => x.id === where.id)!; Object.assign(r, data); return withRels(r); },
    },
    auditLog: { create: async ({ data }: { data: Row }) => (audits.push(data), {}) },
  };
  (globalThis as unknown as { bookingBaseClient: unknown }).bookingBaseClient = { $transaction: async (fn: (t: unknown) => unknown) => fn(tx) };
  return { pays, refunds, entries, audits, sessions };
}

test("validateRefundInput: amount, manual method only, reason required", async () => {
  const { validateRefundInput } = await import("../lib/orders/order-refund-commands");
  const ok = validateRefundInput({ amount: "20,000", method: "BANK_TRANSFER", bankId: "acct-bank", reason: "  Давхар төлсөн " });
  assert.equal(ok.amount.toString(), "20000");
  assert.equal(ok.method, "BANK_TRANSFER");
  assert.equal(ok.bank, "acct-bank");
  assert.equal(ok.reason, "Давхар төлсөн");
  for (const bad of [
    { amount: 0, method: "CASH", reason: "ok" },
    { amount: -5, method: "CASH", reason: "ok" },
    { amount: "1.005", method: "CASH", reason: "ok" },
    { amount: 100, method: "QPAY", reason: "ok" },
    { amount: 100, method: "CASH", reason: " " },
    { amount: 100, method: "CASH", reason: "x".repeat(501) },
    null,
  ]) {
    assert.throws(() => validateRefundInput(bad), code("REFUND_INVALID"), JSON.stringify(bad));
  }
});

test("refundableAmount never goes negative", async () => {
  const { refundableAmount } = await import("../lib/orders/order-refund-commands");
  const { Prisma } = await import("../app/generated/prisma/client");
  assert.equal(refundableAmount(new Prisma.Decimal(100), new Prisma.Decimal(30)).toString(), "70");
  assert.equal(refundableAmount(new Prisma.Decimal(100), new Prisma.Decimal(130)).toString(), "0");
});

test("create: records the refund, an ORDER_REFUND expense in the open session, and leaves the payments untouched", async () => {
  (await import("../lib/tenant-context")).setTenantContext("t1");
  const s = await setup({ paid: [60000, 40000] });
  const { createOrderRefundCommand } = await import("../lib/orders/order-refund-commands");
  const refund = await createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 25000, method: "BANK_TRANSFER", bankId: "acct-bank", reason: "Чанарын гомдол" } });
  assert.equal(refund.amount, "25000");
  assert.equal(refund.bankId, "acct-bank");
  assert.equal(s.entries.length, 1);
  const e = s.entries[0];
  assert.equal(e.direction, "EXPENSE");
  assert.equal(e.typeId, "type-ORDER_REFUND");
  assert.equal(e.sessionId, "s-open");
  assert.equal(e.orderId, "o1");
  assert.equal(e.bankId, "acct-bank");
  assert.equal(s.refunds[0].cashTransactionId, e.id);
  assert.ok(s.pays.every((p) => p.status === "PAID"), "original payments stay PAID");
  assert.equal(s.audits.length, 1);
});

test("create: capped by PAID − live refunds; voided refunds free the amount again", async () => {
  (await import("../lib/tenant-context")).setTenantContext("t1");
  const s = await setup({ paid: [100000] });
  const { createOrderRefundCommand, voidOrderRefundCommand } = await import("../lib/orders/order-refund-commands");
  await createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 70000, method: "CASH", reason: "Хэсэгчилсэн" } });
  await assert.rejects(createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 30001, method: "CASH", reason: "Илүү" } }), code("REFUND_EXCEEDS_PAID"));
  await voidOrderRefundCommand({ actor: OWNER, orderId: "o1", refundId: "r1" });
  assert.notEqual(s.refunds[0].voidedAt, null);
  assert.notEqual(s.entries[0].voidedAt, null, "its ledger expense is voided too");
  await createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 100000, method: "CASH", reason: "Бүтэн" } });
});

test("create: needs cash.manage, an open register, and an account enabled for the order's branch", async () => {
  (await import("../lib/tenant-context")).setTenantContext("t1");
  const { createOrderRefundCommand } = await import("../lib/orders/order-refund-commands");
  await setup();
  await assert.rejects(createOrderRefundCommand({ actor: CASHIER, orderId: "o1", data: { amount: 1000, method: "CASH", reason: "ok" } }), code("REFUND_FORBIDDEN"));
  await setup({ sessionOpen: false });
  await assert.rejects(createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 1000, method: "CASH", reason: "ok" } }), code("CASH_SESSION_CLOSED"));
  await setup();
  await assert.rejects(createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 1000, method: "CARD", reason: "ok" } }), code("PAYMENT_BANK_REQUIRED"));
  await setup({ disabledForBranch: ["acct-pos"] });
  await assert.rejects(createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 1000, method: "CARD", bankId: "acct-pos", reason: "ok" } }), code("PAYMENT_BANK_BRANCH_DISABLED"));
  const s = await setup({ paid: [] });
  await assert.rejects(createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 1, method: "CASH", reason: "ok" } }), code("REFUND_EXCEEDS_PAID"));
  assert.equal(s.entries.length, 0);
});

test("void: refused once the refund's ledger entry sits in a closed session", async () => {
  (await import("../lib/tenant-context")).setTenantContext("t1");
  const s = await setup();
  const { createOrderRefundCommand, voidOrderRefundCommand } = await import("../lib/orders/order-refund-commands");
  await createOrderRefundCommand({ actor: OWNER, orderId: "o1", data: { amount: 5000, method: "CASH", reason: "ok" } });
  s.sessions[0].closedAt = new Date();
  s.sessions.push({ id: "s-next", closedAt: null });
  await assert.rejects(voidOrderRefundCommand({ actor: OWNER, orderId: "o1", refundId: "r1" }), code("CASH_SESSION_ENTRY_LOCKED"));
  assert.equal(s.refunds[0].voidedAt, null);
  await assert.rejects(voidOrderRefundCommand({ actor: OWNER, orderId: "o1", refundId: "nope" }), code("REFUND_NOT_FOUND"));
});

test("payment reverse keeps live refunds covered", async () => {
  const { assertReverseKeepsRefundsCovered } = await import("../lib/orders/order-payment-commands");
  const { Prisma } = await import("../app/generated/prisma/client");
  const tx = (paid: number[], refunded: number | null) => ({
    orderRefund: { aggregate: async () => ({ _sum: { amount: refunded == null ? null : new Prisma.Decimal(refunded) } }) },
    orderPayment: { findMany: async () => paid.map((a) => ({ amount: new Prisma.Decimal(a), paidAt: null })) },
  });
  await assertReverseKeepsRefundsCovered(tx([100, 50], null) as never, "t1", "o1", new Prisma.Decimal(100));
  await assertReverseKeepsRefundsCovered(tx([100, 50], 50) as never, "t1", "o1", new Prisma.Decimal(100));
  await assert.rejects(assertReverseKeepsRefundsCovered(tx([100, 50], 60) as never, "t1", "o1", new Prisma.Decimal(100)), code("PAYMENT_HAS_REFUNDS"));
  const s = await src("lib/orders/order-payment-commands.ts");
  const single = s.slice(s.indexOf("export async function reverseOrderPaymentCommand"), s.indexOf("export async function reverseAllOrderPaymentsCommand"));
  assert.equal(single.match(/assertReverseKeepsRefundsCovered\(/g)?.length, 2, "pre-step and in-tx");
  const all = s.slice(s.indexOf("export async function reverseAllOrderPaymentsCommand"));
  assert.match(all, /PAYMENT_HAS_REFUNDS/);
  assert.match(all, /assertReverseKeepsRefundsCovered\(tx, input\.actor\.tenantId, order\.id,/);
});

test("ORDER_REFUND is a system EXPENSE type, so its ledger entries cannot be voided by hand", async () => {
  const rules = await import("../lib/cash/rules");
  assert.deepEqual(rules.SYSTEM_TYPE_DEFS.find((d) => d.systemKey === "ORDER_REFUND"), { systemKey: "ORDER_REFUND", direction: "EXPENSE", name: "Төлбөрийн буцаалт" });
  assert.throws(() => rules.assertManuallyVoidable({ voidedAt: null, orderPaymentId: null, orderId: "o1", settlementId: null }), code("CASH_SYSTEM_ENTRY"));
});

test("API routes: list needs payments.view, writes need cash.manage + an active subscription", async () => {
  const list = await src("app/api/v1/orders/[id]/refunds/route.ts");
  assert.match(list, /requirePermission\(auth\.user, "payments\.view"\)/);
  assert.match(list, /hasPermission\(auth\.user, "cash\.manage"\)/);
  assert.match(list, /requireActiveSubscriptionApi/);
  assert.match(list, /resolveWorkingBranch/);
  const voidRoute = await src("app/api/v1/orders/[id]/refunds/[refundId]/void/route.ts");
  assert.match(voidRoute, /hasPermission\(auth\.user, "cash\.manage"\)/);
  assert.match(voidRoute, /requireActiveSubscriptionApi/);
});

test("schema + migration: OrderRefund is a Restrict financial record with RLS", async () => {
  const schema = await src("prisma/schema.prisma");
  const block = schema.slice(schema.indexOf("model OrderRefund {"));
  const model = block.slice(0, block.indexOf("\n}\n"));
  assert.match(model, /order\s+ServiceOrder\s+@relation\(fields: \[orderId\], references: \[id\], onDelete: Restrict\)/);
  assert.match(model, /cashTransactionId String\?\s+@unique/);
  const sql = await src("prisma/migrations/20261211120000_order_refunds/migration.sql");
  assert.match(sql, /CREATE TABLE "OrderRefund"/);
  assert.match(sql, /ALTER TABLE "OrderRefund" ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /ALTER TABLE "OrderRefund" FORCE ROW LEVEL SECURITY;/);
  assert.match(sql, /CREATE POLICY tenant_isolation ON "OrderRefund"/);
  assert.doesNotMatch(sql, /DROP |DELETE FROM|UPDATE "/i);
});
