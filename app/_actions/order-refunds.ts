"use server";

// Захиалгын төлбөрийн буцаалт — бизнес дүрэм lib/orders/order-refund-commands.ts-д (мобайл API мөн тэрийг дууддаг).

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { knownAuthorizationMessage } from "@/lib/action-errors";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/auth/roles";
import { ALL_BRANCHES } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { searchRefundableOrders, type RefundableOrderRow } from "@/lib/orders/order-refund-search";
import { revalidateCashPaths } from "@/lib/cash/revalidate";
import { OrderPaymentCommandError } from "@/lib/orders/order-payment-commands";
import { createOrderRefundCommand, voidOrderRefundCommand } from "@/lib/orders/order-refund-commands";
import { assertActiveSubscription } from "@/lib/subscription-server";

export type OrderRefundActionState = { ok: boolean; message?: string; fieldErrors?: Record<string, string> } | null;

function failure(error: unknown, fallback: string): OrderRefundActionState {
  if (error instanceof OrderPaymentCommandError) return { ok: false, message: error.message, fieldErrors: error.fieldErrors };
  return { ok: false, message: knownAuthorizationMessage(error) ?? fallback };
}

function refresh(orderId: string) {
  revalidatePath(`/dashboard/orders/${orderId}`);
  revalidateCashPaths();
}

/** data: { amount, method, bankId?, reason } */
export async function createOrderRefundAction(
  orderId: string,
  data: { amount: string; method: string; bankId?: string; reason: string },
): Promise<OrderRefundActionState> {
  try {
    const user = await requireUser();
    await assertActiveSubscription(user.tenantId);
    await createOrderRefundCommand({ actor: user, orderId, data });
    refresh(orderId);
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    return failure(error, "Буцаалт бүртгэхэд алдаа гарлаа.");
  }
}

export async function voidOrderRefundAction(orderId: string, refundId: string): Promise<OrderRefundActionState> {
  try {
    const user = await requireUser();
    await assertActiveSubscription(user.tenantId);
    await voidOrderRefundCommand({ actor: user, orderId, refundId });
    refresh(orderId);
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    return failure(error, "Буцаалтыг хүчингүй болгоход алдаа гарлаа.");
  }
}

/**
 * «Касс → Зарлага → Төлбөрийн буцаалт» picker: orders of one branch that still have refundable money (cash.manage).
 * Same branch guard as searchPayableOrdersAction: a pinned working branch cannot search another branch.
 */
export async function searchRefundableOrdersAction(input: {
  branchId: string;
  q?: string;
}): Promise<{ ok: true; orders: RefundableOrderRow[] } | { ok: false; message: string }> {
  try {
    const user = await requireUser();
    if (!hasPermission(user, "cash.manage")) return { ok: false, message: "Эрх байхгүй." };
    const branchId = typeof input?.branchId === "string" ? input.branchId.trim() : "";
    if (!branchId) return { ok: false, message: "Салбар сонгоно уу." };
    if (user.workingBranchId && user.workingBranchId !== ALL_BRANCHES && user.workingBranchId !== branchId) {
      return { ok: false, message: "Энэ салбарт эрхгүй." };
    }
    const branch = await prisma.branch.findFirst({ where: { id: branchId, tenantId: user.tenantId, isActive: true }, select: { id: true } });
    if (!branch) return { ok: false, message: "Салбар олдсонгүй." };
    const orders = await searchRefundableOrders({ actor: user, branchId, q: typeof input.q === "string" ? input.q : "" });
    return { ok: true, orders };
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: "Хайлт амжилтгүй." };
  }
}
