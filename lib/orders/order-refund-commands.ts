// Захиалгын төлбөрийн буцаалт (OrderRefund) — үйлчлүүлэгчид мөнгө буцаасныг гараар бүртгэнэ.
//
// Дүрэм:
// - Эрх: cash.manage (эзэн үргэлж). Харах: payments.view + захиалгыг харах эрх (route түвшинд + canViewOrder).
// - Арга: CASH / BANK_TRANSFER / CARD / OTHER (QPay-аар буцаахгүй — QPay төлбөрийг данс/бэлнээр буцаасан гэж бүртгэнэ).
//   Данс/POS заавал, салбарт унтраасан арга татгалзагдана (resolvePaymentAccount + branchId).
// - Дүн: 0 < дүн <= (PAID төлбөрийн нийлбэр − идэвхтэй буцаалт). Анхны төлбөр хэвээр — хаагдсан ээлжийнх ч гэсэн.
// - Касс: захиалгын салбарт нээлттэй ээлж шаардлагатай (assertCashSessionOpen) — буцаалт тэр ээлжид
//   ORDER_REFUND ЗАРЛАГА болж орно. Захиалгын paidAmount / paymentStatus / авлага өөрчлөгдөхгүй.
// - Хүчингүй болгох: кассын бичлэг нь хаагдаагүй ээлжид байхад л (CASH_SESSION_ENTRY_LOCKED).
// - Цуврал: бүгд захиалгын мөрийн lock дотор (withOrderTransaction) — төлбөр/буцаалт зэрэг ирэхэд дүн давхцахгүй.

import { Prisma } from "@/app/generated/prisma/client";
import { logAudit } from "@/lib/audit";
import { canViewOrder } from "@/lib/auth/order-access";
import { hasPermission } from "@/lib/auth/roles";
import { CashError, MAX_CASH_AMOUNT, MAX_VOID_REASON_LENGTH, parseCashAmount, requireManualMethod, type CashManualMethod } from "@/lib/cash/rules";
import {
  assertCashSessionOpen,
  assertEntryNotInClosedSession,
  CASH_SESSION_CLOSED_CODE,
  CASH_SESSION_CLOSED_MESSAGE,
  CASH_SESSION_ENTRY_LOCKED_CODE,
  CASH_SESSION_ENTRY_LOCKED_MESSAGE,
  closedSessionEntryWhere,
  resolveCashSessionId,
} from "@/lib/cash/session-attach";
import { getSystemTypeId } from "@/lib/cash/types";
import { ORDER_PAYMENT_METHOD_LABEL, formatTugrik } from "@/lib/orders";
import { isOrderBranchInScope, type OrderCommandScope } from "@/lib/orders/order-commands";
import { OrderPaymentCommandError, type OrderPaymentCommandActor } from "@/lib/orders/order-payment-commands";
import { liveRefundTotal, paidLedger } from "@/lib/orders/order-payment-totals";
import { withOrderTransaction } from "@/lib/order-time-booking";
import { BANK_REF_SELECT, bankRef, PaymentAccountError, resolvePaymentAccount } from "@/lib/payment-accounts";
import { prisma, type PrismaTransactionClient } from "@/lib/prisma";

export const MIN_REFUND_REASON_LENGTH = 2;
export const MAX_REFUND_REASON_LENGTH = 500;
export const REFUND_EXCEEDS_PAID_MESSAGE = "Буцаах дүн төлөгдсөн дүнгээс хэтэрч байна.";

export type ValidatedRefundInput = {
  amount: Prisma.Decimal;
  method: CashManualMethod;
  bank: string | null;
  reason: string;
};

const invalid = (field: string, message: string, code = "REFUND_INVALID") =>
  new OrderPaymentCommandError(message, 422, code, { [field]: message });

/** Pure shape validation of a refund request (web form payload or API JSON). */
export function validateRefundInput(input: unknown): ValidatedRefundInput {
  if (input == null || typeof input !== "object" || Array.isArray(input)) throw invalid("body", "Буруу хүсэлт.");
  const o = input as Record<string, unknown>;
  const amount = parseCashAmount(o.amount);
  if (!amount || amount.lte(0) || amount.gt(MAX_CASH_AMOUNT) || amount.decimalPlaces() > 2) throw invalid("amount", "Дүнг зөв оруулна уу.");
  let method: CashManualMethod;
  try {
    method = requireManualMethod(o.method);
  } catch (error) {
    if (error instanceof CashError) throw invalid("method", "Буцаалтын арга буруу (бэлэн, данс, карт, бусад).");
    throw error;
  }
  const bank = typeof o.bankId === "string" && o.bankId.trim() ? o.bankId.trim() : typeof o.bank === "string" && o.bank.trim() ? o.bank.trim() : null;
  const reason = typeof o.reason === "string" ? o.reason.trim() : "";
  if (reason.length < MIN_REFUND_REASON_LENGTH || reason.length > MAX_REFUND_REASON_LENGTH) {
    throw invalid("reason", `Шалтгаан ${MIN_REFUND_REASON_LENGTH}–${MAX_REFUND_REASON_LENGTH} тэмдэгт байна.`);
  }
  return { amount, method, bank, reason };
}

/** How much can still be refunded: PAID total − live refunds (never negative). */
export function refundableAmount(paid: Prisma.Decimal, refunded: Prisma.Decimal): Prisma.Decimal {
  const left = paid.minus(refunded);
  return left.lt(0) ? new Prisma.Decimal(0) : left;
}

export function canManageRefunds(actor: Parameters<typeof hasPermission>[0]): boolean {
  return hasPermission(actor, "cash.manage");
}

function assertRefundPermission(actor: OrderPaymentCommandActor) {
  if (!canManageRefunds(actor)) {
    throw new OrderPaymentCommandError("Танд төлбөр буцаах эрх байхгүй (кассыг удирдах эрх шаардлагатай).", 403, "REFUND_FORBIDDEN");
  }
}

const REFUND_ORDER_SELECT = { id: true, number: true, branchId: true, customerId: true, tenantId: true } satisfies Prisma.ServiceOrderSelect;
type RefundOrder = { id: string; number: string; branchId: string; customerId: string | null; tenantId: string };

const registerClosed = () => new OrderPaymentCommandError(CASH_SESSION_CLOSED_MESSAGE, 409, CASH_SESSION_CLOSED_CODE);

export const REFUND_SELECT = {
  id: true,
  orderId: true,
  branchId: true,
  amount: true,
  method: true,
  reason: true,
  createdAt: true,
  voidedAt: true,
  cashTransactionId: true,
  bankAccount: { select: BANK_REF_SELECT },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
  voidedBy: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.OrderRefundSelect;

type RefundRow = Prisma.OrderRefundGetPayload<{ select: typeof REFUND_SELECT }>;

const personName = (u: { firstName: string; lastName: string } | null) => (u ? [u.lastName, u.firstName].filter(Boolean).join(" ") || null : null);

/** JSON shape shared by web and /api/v1 (amounts as strings, dates ISO). `locked` = its ledger entry sits in a closed session. */
export function serializeRefund(row: RefundRow, locked = false) {
  return {
    id: row.id,
    orderId: row.orderId,
    branchId: row.branchId,
    amount: row.amount.toString(),
    method: row.method,
    methodLabel: ORDER_PAYMENT_METHOD_LABEL[row.method as keyof typeof ORDER_PAYMENT_METHOD_LABEL] ?? row.method,
    ...bankRef(row.bankAccount),
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy ? { id: row.createdBy.id, name: personName(row.createdBy) } : null,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidedBy: row.voidedBy ? { id: row.voidedBy.id, name: personName(row.voidedBy) } : null,
    locked,
  };
}

export type SerializedRefund = ReturnType<typeof serializeRefund>;

async function lockedRefundIds(client: PrismaTransactionClient | typeof prisma, tenantId: string, rows: ReadonlyArray<{ id: string; cashTransactionId: string | null; voidedAt: Date | null }>) {
  const entryIds = rows.filter((r) => !r.voidedAt && r.cashTransactionId).map((r) => r.cashTransactionId!);
  if (entryIds.length === 0) return new Set<string>();
  const locked = await client.cashTransaction.findMany({ where: closedSessionEntryWhere({ tenantId, id: { in: entryIds } }), select: { id: true } });
  const lockedEntries = new Set(locked.map((e) => e.id));
  return new Set(rows.filter((r) => r.cashTransactionId && lockedEntries.has(r.cashTransactionId)).map((r) => r.id));
}

export async function createOrderRefundCommand(input: {
  actor: OrderPaymentCommandActor;
  orderId: string;
  data: unknown;
  scope?: OrderCommandScope;
}) {
  assertRefundPermission(input.actor);
  const v = validateRefundInput(input.data);
  const tenantId = input.actor.tenantId;
  return withOrderTransaction(tenantId, input.orderId, REFUND_ORDER_SELECT, async (tx, raw) => {
    const order = raw as RefundOrder | null;
    if (!order) throw new OrderPaymentCommandError("Засварын хуудас олдсонгүй.", 404, "ORDER_NOT_FOUND");
    if (!isOrderBranchInScope(input.actor, order.branchId, input.scope)) {
      throw new OrderPaymentCommandError("Зөвхөн өөрийн салбарын засварын хуудсыг удирдана.", 404, "ORDER_OUT_OF_SCOPE");
    }
    await assertCashSessionOpen(tx, tenantId, order.branchId, registerClosed);
    const [{ paid }, refunded] = await Promise.all([paidLedger(tx, tenantId, order.id), liveRefundTotal(tx, tenantId, order.id)]);
    const available = refundableAmount(paid, refunded);
    if (v.amount.gt(available)) {
      throw new OrderPaymentCommandError(
        `${REFUND_EXCEEDS_PAID_MESSAGE} Буцааж болох дүн: ${formatTugrik(available.toString())}.`,
        422,
        "REFUND_EXCEEDS_PAID",
        { amount: `Хамгийн ихдээ ${formatTugrik(available.toString())}.` },
      );
    }
    let account;
    try {
      account = await resolvePaymentAccount(tx, tenantId, v.method, v.bank, order.branchId);
    } catch (error) {
      if (error instanceof PaymentAccountError) throw new OrderPaymentCommandError(error.message, error.status, error.code, { bank: error.message });
      throw error;
    }
    const typeId = await getSystemTypeId(tx, tenantId, "ORDER_REFUND");
    const sessionId = await resolveCashSessionId(tx, { tenantId, branchId: order.branchId, method: v.method });
    const entry = await tx.cashTransaction.create({
      data: {
        tenantId,
        branchId: order.branchId,
        direction: "EXPENSE",
        typeId,
        amount: v.amount,
        method: v.method,
        bankId: account?.id ?? null,
        occurredAt: new Date(),
        note: `Буцаалт · #${order.number}: ${v.reason}`.slice(0, 1000),
        customerId: order.customerId,
        orderId: order.id,
        sessionId,
        createdById: input.actor.id,
      },
      select: { id: true },
    });
    const refund = await tx.orderRefund.create({
      data: {
        tenantId,
        orderId: order.id,
        branchId: order.branchId,
        amount: v.amount,
        method: v.method,
        bankId: account?.id ?? null,
        reason: v.reason,
        cashTransactionId: entry.id,
        createdById: input.actor.id,
      },
      select: REFUND_SELECT,
    });
    await logAudit({
      tenantId,
      userId: input.actor.id,
      branchId: order.branchId,
      entity: "ServiceOrder",
      entityId: order.id,
      action: "PAYMENT_CHANGE",
      summary: `Төлбөр буцаав: ${ORDER_PAYMENT_METHOD_LABEL[v.method]}${account ? ` (${account.name})` : ""} · ${formatTugrik(v.amount.toString())} — ${v.reason}`,
      after: { refundId: refund.id, amount: v.amount.toString(), method: v.method, bankId: account?.id ?? null, reason: v.reason, refundedTotal: refunded.plus(v.amount).toString() },
    }, tx);
    return serializeRefund(refund);
  });
}

export async function voidOrderRefundCommand(input: {
  actor: OrderPaymentCommandActor;
  orderId: string;
  refundId: string;
  reason?: string | null;
  scope?: OrderCommandScope;
}) {
  assertRefundPermission(input.actor);
  const voidReason = (input.reason ?? "").trim().slice(0, MAX_VOID_REASON_LENGTH) || "Буцаалтыг хүчингүй болгов";
  const tenantId = input.actor.tenantId;
  return withOrderTransaction(tenantId, input.orderId, REFUND_ORDER_SELECT, async (tx, raw) => {
    const order = raw as RefundOrder | null;
    if (!order) throw new OrderPaymentCommandError("Засварын хуудас олдсонгүй.", 404, "ORDER_NOT_FOUND");
    if (!isOrderBranchInScope(input.actor, order.branchId, input.scope)) {
      throw new OrderPaymentCommandError("Зөвхөн өөрийн салбарын засварын хуудсыг удирдана.", 404, "ORDER_OUT_OF_SCOPE");
    }
    const refund = await tx.orderRefund.findFirst({
      where: { id: input.refundId, tenantId, orderId: order.id, voidedAt: null },
      select: { id: true, amount: true, method: true, cashTransactionId: true },
    });
    if (!refund) throw new OrderPaymentCommandError("Буцаалт олдсонгүй эсвэл аль хэдийн хүчингүй болсон.", 404, "REFUND_NOT_FOUND");
    // Order row lock, then Branch lock (assertCashSessionOpen), then the closed-session check — same order as a payment reverse.
    await assertCashSessionOpen(tx, tenantId, order.branchId, registerClosed);
    if (refund.cashTransactionId) {
      await assertEntryNotInClosedSession(
        tx,
        { tenantId, id: refund.cashTransactionId },
        () => new OrderPaymentCommandError(CASH_SESSION_ENTRY_LOCKED_MESSAGE, 409, CASH_SESSION_ENTRY_LOCKED_CODE),
      );
    }
    const now = new Date();
    if (refund.cashTransactionId) {
      await tx.cashTransaction.updateMany({
        where: { tenantId, id: refund.cashTransactionId, voidedAt: null },
        data: { voidedAt: now, voidedById: input.actor.id, voidReason },
      });
    }
    const updated = await tx.orderRefund.update({ where: { id: refund.id }, data: { voidedAt: now, voidedById: input.actor.id }, select: REFUND_SELECT });
    await logAudit({
      tenantId,
      userId: input.actor.id,
      branchId: order.branchId,
      entity: "ServiceOrder",
      entityId: order.id,
      action: "PAYMENT_CHANGE",
      summary: `Буцаалтыг хүчингүй болгов: ${ORDER_PAYMENT_METHOD_LABEL[refund.method as keyof typeof ORDER_PAYMENT_METHOD_LABEL] ?? refund.method} · ${formatTugrik(refund.amount.toString())}`,
      after: { refundId: refund.id, voidReason },
    }, tx);
    return serializeRefund(updated);
  });
}

/** Refunds of one order (newest first) + totals. Caller checks payments.view; this checks branch scope + order visibility. */
export async function listOrderRefunds(input: { actor: OrderPaymentCommandActor; orderId: string; scope?: OrderCommandScope }) {
  const tenantId = input.actor.tenantId;
  const order = await prisma.serviceOrder.findFirst({
    where: { id: input.orderId, tenantId },
    // items: "item" горимын мөрийн засварчин (canViewOrder).
    select: { id: true, branchId: true, assignedToId: true, items: { select: { assignedToId: true } } },
  });
  if (!order) throw new OrderPaymentCommandError("Засварын хуудас олдсонгүй.", 404, "ORDER_NOT_FOUND");
  if (!isOrderBranchInScope(input.actor, order.branchId, input.scope) || !canViewOrder(input.actor, order)) {
    throw new OrderPaymentCommandError("Танд энэ төлбөрийг харах эрх байхгүй.", 403, "ORDER_VIEW_FORBIDDEN");
  }
  const [rows, paidRows] = await Promise.all([
    prisma.orderRefund.findMany({ where: { tenantId, orderId: order.id }, orderBy: { createdAt: "desc" }, select: REFUND_SELECT }),
    prisma.orderPayment.aggregate({ where: { tenantId, orderId: order.id, status: "PAID" }, _sum: { amount: true } }),
  ]);
  const locked = await lockedRefundIds(prisma, tenantId, rows);
  const refunded = rows.filter((r) => !r.voidedAt).reduce((sum, r) => sum.plus(r.amount), new Prisma.Decimal(0));
  const paid = paidRows._sum.amount ?? new Prisma.Decimal(0);
  return {
    refunds: rows.map((r) => serializeRefund(r, locked.has(r.id))),
    paid: paid.toString(),
    refunded: refunded.toString(),
    refundable: refundableAmount(paid, refunded).toString(),
  };
}
