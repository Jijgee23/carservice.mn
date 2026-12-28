// Төлбөрийн арга салбараар (per-branch payment methods). Opt-out: every active tenant PaymentAccount and the tenant's
// QPay are available in every branch unless turned off here (BranchDisabledPaymentAccount rows, Branch.qpayDisabled).
// CASH («Бэлэн») is never turned off per branch, and «Бусад» (OTHER) is always offered.
// Enforcement for new money lives in resolvePaymentAccount (branchId argument) and the QPay invoice command.

import { logAudit } from "@/lib/audit";
import { branchScopeId, eligibleBranchIds, hasPermission } from "@/lib/auth/roles";
import { prisma } from "@/lib/prisma";
import { PaymentAccountError, type PaymentAccountTypeValue } from "@/lib/payment-accounts";
import type { PaymentAccountActor } from "@/lib/payment-account-service";

export const QPAY_BRANCH_DISABLED_MESSAGE = "Энэ салбарт QPay-ээр төлбөр авахгүй тохиргоотой байна.";

export type BranchPaymentAccountItem = {
  id: string;
  type: PaymentAccountTypeValue;
  name: string;
  accountNumber: string | null;
  terminalId: string | null;
  isTest: boolean;
  /** Available in this branch (CASH is always true and cannot be changed). */
  enabled: boolean;
  /** false for CASH. */
  configurable: boolean;
};

export type BranchPaymentConfig = {
  branchId: string;
  accounts: BranchPaymentAccountItem[];
  /** Tenant QPay is set up and enabled — only then is the branch QPay switch meaningful. */
  qpayAvailable: boolean;
  /** QPay offered in this branch (false when the tenant has no QPay or the branch turned it off). */
  qpayEnabled: boolean;
};

type QPayReader = {
  branch: { findFirst(args: never): Promise<unknown> };
};

/** True when the branch turned QPay off. Tenant-level QPay availability is checked separately (TenantQPaySettings). */
export async function isBranchQPayDisabled(client: QPayReader, tenantId: string, branchId: string): Promise<boolean> {
  const reader = client.branch as unknown as { findFirst(args: unknown): Promise<{ qpayDisabled: boolean } | null> };
  const row = await reader.findFirst({ where: { id: branchId, tenantId }, select: { qpayDisabled: true } });
  return Boolean(row?.qpayDisabled);
}

/** QPay offered for an order/entry in this branch: tenant QPay enabled and not turned off for the branch. */
export async function isQPayEnabledForBranch(tenantId: string, branchId: string): Promise<boolean> {
  const [settings, branch] = await Promise.all([
    prisma.tenantQPaySettings.findUnique({ where: { tenantId }, select: { enabled: true } }),
    prisma.branch.findFirst({ where: { id: branchId, tenantId }, select: { qpayDisabled: true } }),
  ]);
  return Boolean(settings?.enabled) && !branch?.qpayDisabled;
}

export async function getBranchPaymentConfig(tenantId: string, branchId: string): Promise<BranchPaymentConfig | null> {
  const [branch, accounts, disabled, qpay] = await Promise.all([
    prisma.branch.findFirst({ where: { id: branchId, tenantId }, select: { id: true, qpayDisabled: true } }),
    prisma.paymentAccount.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ type: "asc" }, { name: "asc" }, { id: "asc" }],
      select: { id: true, type: true, name: true, accountNumber: true, terminalId: true, isTest: true },
    }),
    prisma.branchDisabledPaymentAccount.findMany({ where: { tenantId, branchId }, select: { paymentAccountId: true } }),
    prisma.tenantQPaySettings.findUnique({ where: { tenantId }, select: { enabled: true } }),
  ]);
  if (!branch) return null;
  const off = new Set(disabled.map((d) => d.paymentAccountId));
  const qpayAvailable = Boolean(qpay?.enabled);
  return {
    branchId: branch.id,
    accounts: accounts.map((a) => {
      const configurable = a.type !== "CASH";
      return {
        id: a.id,
        type: a.type as PaymentAccountTypeValue,
        name: a.name,
        accountNumber: a.accountNumber,
        terminalId: a.terminalId,
        isTest: a.isTest,
        enabled: !configurable || !off.has(a.id),
        configurable,
      };
    }),
    qpayAvailable,
    qpayEnabled: qpayAvailable && !branch.qpayDisabled,
  };
}

export type BranchPaymentInput = { disabledAccountIds: string[]; qpayDisabled?: boolean };

/** Pure shape validation of the PUT body / form payload. */
export function validateBranchPaymentInput(input: unknown): BranchPaymentInput {
  const bad = (message: string) => new PaymentAccountError(message, "PAYMENT_ACCOUNT_INVALID", 422, { body: message });
  if (input == null || typeof input !== "object" || Array.isArray(input)) throw bad("Буруу хүсэлт.");
  const o = input as Record<string, unknown>;
  if (!Array.isArray(o.disabledAccountIds) || o.disabledAccountIds.some((x) => typeof x !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(x))) {
    throw bad("disabledAccountIds буруу байна.");
  }
  if (o.disabledAccountIds.length > 500) throw bad("Хэт олон төлбөрийн арга.");
  if (o.qpayDisabled !== undefined && typeof o.qpayDisabled !== "boolean") throw bad("qpayDisabled буруу байна.");
  return { disabledAccountIds: [...new Set(o.disabledAccountIds as string[])], qpayDisabled: o.qpayDisabled as boolean | undefined };
}

/**
 * Replaces the branch's opt-out list (and optionally its QPay switch). Requires cash.manage, like the tenant
 * «Төлбөрийн аргууд» page. Ids must be this tenant's non-CASH accounts; the branch must belong to the tenant.
 */
export async function setBranchPaymentMethods(input: {
  actor: PaymentAccountActor & { branchId?: string | null; assignableBranchIds?: string[] };
  branchId: string;
  data: unknown;
}): Promise<BranchPaymentConfig> {
  if (!hasPermission(input.actor, "cash.manage")) {
    throw new PaymentAccountError("Танд кассыг удирдах эрх байхгүй.", "CASH_MANAGE_FORBIDDEN", 403);
  }
  // Салбарт оноогдсон (owner биш) ажилтан зөвхөн өөрийн ажиллаж болох салбарын тохиргоог өөрчилнө —
  // cash.manage эрх нь бусад салбарын QPay/дансыг унтраах эрх биш. Олдоогүйтэй ижил 404 (салбар байгаа эсэхийг задруулахгүй).
  const ownBranchId = branchScopeId({ isOwner: input.actor.isOwner, branchId: input.actor.branchId ?? null });
  if (
    ownBranchId != null &&
    !eligibleBranchIds({ branchId: ownBranchId, assignableBranchIds: input.actor.assignableBranchIds ?? [] }).includes(input.branchId)
  ) {
    throw new PaymentAccountError("Салбар олдсонгүй.", "PAYMENT_ACCOUNT_NOT_FOUND", 404);
  }
  const v = validateBranchPaymentInput(input.data);
  const tenantId = input.actor.tenantId;
  await prisma.$transaction(async (tx) => {
    const branch = await tx.branch.findFirst({ where: { id: input.branchId, tenantId }, select: { id: true, name: true, qpayDisabled: true } });
    if (!branch) throw new PaymentAccountError("Салбар олдсонгүй.", "PAYMENT_ACCOUNT_NOT_FOUND", 404);
    const accounts = v.disabledAccountIds.length
      ? await tx.paymentAccount.findMany({ where: { tenantId, id: { in: v.disabledAccountIds } }, select: { id: true, type: true } })
      : [];
    if (accounts.length !== v.disabledAccountIds.length) {
      throw new PaymentAccountError("Төлбөрийн арга олдсонгүй.", "PAYMENT_ACCOUNT_NOT_FOUND", 404);
    }
    if (accounts.some((a) => a.type === "CASH")) {
      throw new PaymentAccountError("«Бэлэн»-ийг салбараар унтраах боломжгүй.", "PAYMENT_ACCOUNT_INVALID", 422, { body: "«Бэлэн»-ийг унтраах боломжгүй." });
    }
    const before = await tx.branchDisabledPaymentAccount.findMany({ where: { tenantId, branchId: branch.id }, select: { paymentAccountId: true } });
    await tx.branchDisabledPaymentAccount.deleteMany({ where: { tenantId, branchId: branch.id } });
    if (v.disabledAccountIds.length) {
      await tx.branchDisabledPaymentAccount.createMany({
        data: v.disabledAccountIds.map((paymentAccountId) => ({ tenantId, branchId: branch.id, paymentAccountId })),
      });
    }
    if (v.qpayDisabled !== undefined && v.qpayDisabled !== branch.qpayDisabled) {
      await tx.branch.update({ where: { id: branch.id }, data: { qpayDisabled: v.qpayDisabled } });
    }
    await logAudit({
      tenantId,
      userId: input.actor.id,
      branchId: branch.id,
      entity: "Branch",
      entityId: branch.id,
      action: "UPDATE",
      summary: `Салбарын төлбөрийн арга өөрчлөв: ${branch.name}`,
      before: { disabledAccountIds: before.map((b) => b.paymentAccountId).sort(), qpayDisabled: branch.qpayDisabled },
      after: { disabledAccountIds: [...v.disabledAccountIds].sort(), qpayDisabled: v.qpayDisabled ?? branch.qpayDisabled },
    }, tx);
  });
  return (await getBranchPaymentConfig(tenantId, input.branchId))!;
}
