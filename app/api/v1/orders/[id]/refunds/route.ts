// GET/POST /api/v1/orders/[id]/refunds — захиалгын төлбөрийн буцаалт (lib/orders/order-refund-commands.ts).
import { jsonError, jsonOk, requireApiUser, requirePermission } from "@/lib/api";
import { hasPermission } from "@/lib/auth/roles";
import { resolveWorkingBranch } from "@/lib/auth/api-branch";
import { requireActiveSubscriptionApi } from "@/lib/subscription-server";
import { OrderPaymentCommandError } from "@/lib/orders/order-payment-commands";
import { createOrderRefundCommand, listOrderRefunds } from "@/lib/orders/order-refund-commands";

function commandError(error: unknown) {
  if (error instanceof OrderPaymentCommandError) return jsonError(error.status, error.message, { code: error.code, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) });
  console.error("[orders/refunds] command failed", error instanceof Error ? { name: error.name } : { name: "UnknownError" });
  return jsonError(500, "Серверийн алдаа гарлаа. Дахин оролдоно уу.");
}

/** GET — 200 { refunds: [...], paid, refunded, refundable, canRefund }. Эрх: payments.view + захиалгыг харах. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(req);
  if (auth.response) return auth.response;
  const denied = requirePermission(auth.user, "payments.view");
  if (denied) return denied;
  const { id } = await ctx.params;
  const scopeResult = await resolveWorkingBranch(req, auth.user);
  if (scopeResult.response) return scopeResult.response;
  try {
    const result = await listOrderRefunds({ actor: auth.user, orderId: id, scope: scopeResult.branchId });
    return jsonOk({ ...result, canRefund: hasPermission(auth.user, "cash.manage") });
  } catch (error) {
    return commandError(error);
  }
}

/** POST { amount, method: CASH|BANK_TRANSFER|CARD|OTHER, bankId?, reason } — 201 { refund }. Эрх: cash.manage; багц идэвхтэй. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(req);
  if (auth.response) return auth.response;
  if (!hasPermission(auth.user, "cash.manage")) {
    return jsonError(403, "Танд төлбөр буцаах эрх байхгүй (кассыг удирдах эрх шаардлагатай).", { code: "REFUND_FORBIDDEN" });
  }
  const locked = await requireActiveSubscriptionApi(auth.user);
  if (locked) return locked;
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, "JSON body шаардлагатай."); }
  const { id } = await ctx.params;
  const scopeResult = await resolveWorkingBranch(req, auth.user);
  if (scopeResult.response) return scopeResult.response;
  try {
    const refund = await createOrderRefundCommand({ actor: auth.user, orderId: id, data: body, scope: scopeResult.branchId });
    return jsonOk({ refund }, { status: 201 });
  } catch (error) {
    return commandError(error);
  }
}
