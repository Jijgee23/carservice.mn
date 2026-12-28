import { Prisma } from "@/app/generated/prisma/client";
import { orderReadWhere, type OrderAccessUser } from "@/lib/auth/order-access";
import { prisma } from "@/lib/prisma";
import { orderTextSearchWhere } from "./order-payment-search";

export const REFUNDABLE_ORDER_SEARCH_LIMIT = 20;
/** Candidates fetched before the refundable (paid − refunded > 0) filter, which needs the aggregates. */
const CANDIDATE_LIMIT = 60;

export type RefundableOrderRow = {
  id: string;
  number: string;
  plate: string | null;
  customerName: string;
  customerPhone: string;
  createdAt: string;
  status: string;
  /** Σ PAID payments — the same base createOrderRefundCommand caps against. */
  paid: string;
  /** Σ live (not voided) refunds. */
  refunded: string;
  refundable: string;
};

/**
 * «Касс → Зарлага → Төлбөрийн буцаалт»: orders of ONE branch that still have money to give back (paid − refunded > 0).
 * Any status (a cancelled order is the classic refund case); internal orders never take customer payments.
 * Tenant + branch + the actor's read access are unconditional ANDs.
 */
export async function searchRefundableOrders(input: {
  actor: OrderAccessUser & { tenantId: string };
  branchId: string;
  q?: string | null;
}): Promise<RefundableOrderRow[]> {
  const tenantId = input.actor.tenantId;
  const and: Prisma.ServiceOrderWhereInput[] = [orderReadWhere(input.actor)];
  const match = orderTextSearchWhere(input.q);
  if (match) and.push(match);
  const rows = await prisma.serviceOrder.findMany({
    where: { tenantId, branchId: input.branchId, isInternal: false, payments: { some: { status: "PAID" } }, AND: and },
    orderBy: { createdAt: "desc" },
    take: CANDIDATE_LIMIT,
    select: {
      id: true,
      number: true,
      plateSnapshot: true,
      status: true,
      createdAt: true,
      customer: { select: { fullName: true, phone: true } },
      vehicle: { select: { plate: true } },
    },
  });
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [paidGroups, refundGroups] = await Promise.all([
    prisma.orderPayment.groupBy({ by: ["orderId"], where: { tenantId, orderId: { in: ids }, status: "PAID" }, _sum: { amount: true } }),
    prisma.orderRefund.groupBy({ by: ["orderId"], where: { tenantId, orderId: { in: ids }, voidedAt: null }, _sum: { amount: true } }),
  ]);
  const sumOf = (groups: Array<{ orderId: string; _sum: { amount: Prisma.Decimal | null } | null }>) =>
    new Map(groups.map((g) => [g.orderId, new Prisma.Decimal((g._sum?.amount ?? 0).toString())]));
  const paid = sumOf(paidGroups);
  const refunded = sumOf(refundGroups);
  const out: RefundableOrderRow[] = [];
  for (const r of rows) {
    const p = paid.get(r.id) ?? new Prisma.Decimal(0);
    const f = refunded.get(r.id) ?? new Prisma.Decimal(0);
    const left = p.minus(f);
    if (left.lte(0)) continue;
    out.push({
      id: r.id,
      number: r.number,
      plate: r.vehicle?.plate ?? r.plateSnapshot ?? null,
      customerName: r.customer.fullName,
      customerPhone: r.customer.phone,
      createdAt: r.createdAt.toISOString(),
      status: r.status,
      paid: p.toString(),
      refunded: f.toString(),
      refundable: left.toString(),
    });
    if (out.length >= REFUNDABLE_ORDER_SEARCH_LIMIT) break;
  }
  return out;
}
