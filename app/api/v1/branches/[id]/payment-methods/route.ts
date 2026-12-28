// GET/PUT /api/v1/branches/[id]/payment-methods — Төлбөрийн арга салбараар (lib/branch-payment-methods.ts).
// Opt-out: every active tenant payment account (and tenant QPay) is on in every branch unless turned off here.
// «Бэлэн» (CASH) and «Бусад» (OTHER) are always on. Same rules as the web «Тохиргоо» tab.

import { jsonError, jsonOk, requireApiUser } from "@/lib/api";
import { hasPermission } from "@/lib/auth/roles";
import { getBranchPaymentConfig, setBranchPaymentMethods } from "@/lib/branch-payment-methods";
import { PaymentAccountError } from "@/lib/payment-accounts";
import { requireActiveSubscriptionApi } from "@/lib/subscription-server";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET — 200 { branchId, accounts: [{ id, type, name, accountNumber, terminalId, isTest, enabled, configurable }],
 * qpayAvailable, qpayEnabled }. Эрх: branches.edit эсвэл cash.manage. 404 NOT_FOUND.
 */
export async function GET(req: Request, ctx: Ctx) {
  const auth = await requireApiUser(req);
  if (auth.response) return auth.response;
  if (!hasPermission(auth.user, "branches.edit") && !hasPermission(auth.user, "cash.manage")) {
    return jsonError(403, "Танд энэ үйлдэл хийх эрх байхгүй.", { code: "FORBIDDEN" });
  }
  const { id } = await ctx.params;
  const config = await getBranchPaymentConfig(auth.user.tenantId, id);
  if (!config) return jsonError(404, "Салбар олдсонгүй.", { code: "NOT_FOUND" });
  return jsonOk(config);
}

/**
 * PUT { disabledAccountIds: string[], qpayDisabled?: boolean } — салбарт унтраах аргуудын жагсаалтыг бүхэлд нь солино.
 * Эрх: cash.manage; идэвхтэй багц. 200 — GET-тэй ижил хэлбэр. 404 (салбар/арга олдсонгүй), 422 (CASH, буруу body).
 */
export async function PUT(req: Request, ctx: Ctx) {
  const auth = await requireApiUser(req);
  if (auth.response) return auth.response;
  if (!hasPermission(auth.user, "cash.manage")) {
    return jsonError(403, "Танд кассыг удирдах эрх байхгүй.", { code: "CASH_MANAGE_FORBIDDEN" });
  }
  const locked = await requireActiveSubscriptionApi(auth.user);
  if (locked) return locked;
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, "JSON body шаардлагатай."); }
  const { id } = await ctx.params;
  try {
    return jsonOk(await setBranchPaymentMethods({ actor: auth.user, branchId: id, data: body }));
  } catch (error) {
    if (error instanceof PaymentAccountError) {
      return jsonError(error.status, error.message, { code: error.code, fieldErrors: error.fieldErrors });
    }
    console.error("[branches/payment-methods] update failed");
    return jsonError(500, "Серверийн алдаа гарлаа. Дахин оролдоно уу.");
  }
}
