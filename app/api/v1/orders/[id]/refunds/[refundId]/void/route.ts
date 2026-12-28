// POST /api/v1/orders/[id]/refunds/[refundId]/void — алдаатай буцаалтыг хүчингүй болгох (кассын бичлэг нь нээлттэй ээлжид байхад).
import { jsonError, jsonOk, requireApiUser } from "@/lib/api";
import { hasPermission } from "@/lib/auth/roles";
import { resolveWorkingBranch } from "@/lib/auth/api-branch";
import { requireActiveSubscriptionApi } from "@/lib/subscription-server";
import { OrderPaymentCommandError } from "@/lib/orders/order-payment-commands";
import { voidOrderRefundCommand } from "@/lib/orders/order-refund-commands";

/** Body (заавал биш): { reason?: string } — 200 { refund }. Эрх: cash.manage; багц идэвхтэй. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; refundId: string }> }) {
  const auth = await requireApiUser(req);
  if (auth.response) return auth.response;
  if (!hasPermission(auth.user, "cash.manage")) {
    return jsonError(403, "Танд төлбөр буцаах эрх байхгүй (кассыг удирдах эрх шаардлагатай).", { code: "REFUND_FORBIDDEN" });
  }
  const locked = await requireActiveSubscriptionApi(auth.user);
  if (locked) return locked;
  let reason: string | null = null;
  try {
    const body = (await req.json()) as { reason?: unknown } | null;
    if (body && typeof body.reason === "string") reason = body.reason;
  } catch { /* body заавал биш */ }
  const { id, refundId } = await ctx.params;
  const scopeResult = await resolveWorkingBranch(req, auth.user);
  if (scopeResult.response) return scopeResult.response;
  try {
    const refund = await voidOrderRefundCommand({ actor: auth.user, orderId: id, refundId, reason, scope: scopeResult.branchId });
    return jsonOk({ refund });
  } catch (error) {
    if (error instanceof OrderPaymentCommandError) return jsonError(error.status, error.message, { code: error.code });
    console.error("[orders/refunds/void] command failed", error instanceof Error ? { name: error.name } : { name: "UnknownError" });
    return jsonError(500, "Серверийн алдаа гарлаа. Дахин оролдоно уу.");
  }
}
