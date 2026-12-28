"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { updateBranchPaymentMethodsAction } from "@/app/_actions/branches";
import { SwitchRow } from "@/app/dashboard/settings/_components/compact";
import { PAYMENT_ACCOUNT_TYPE_LABEL, TEST_BADGE, paymentAccountHint } from "@/lib/payment-accounts";
import type { BranchPaymentConfig } from "@/lib/branch-payment-methods";

const CARD = "rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)]";

/**
 * «Тохиргоо» таб → Төлбөрийн аргууд: тенантын арга бүрийг энэ салбарт идэвхжүүлэх/унтраах. Анхдагч — бүгд идэвхтэй.
 * «Бэлэн» болон «Бусад» үргэлж байна. Switch бүр шууд хадгалагдана; алдаа гарвал буцна.
 */
export function BranchPaymentMethodsSection({
  config,
  canManage,
  manageHref,
}: {
  config: BranchPaymentConfig;
  canManage: boolean;
  /** «Төлбөрийн аргууд» хуудас руу (cash.manage) — null бол холбоосгүй. */
  manageHref: string | null;
}) {
  const [disabled, setDisabled] = useState<Set<string>>(
    () => new Set(config.accounts.filter((a) => a.configurable && !a.enabled).map((a) => a.id)),
  );
  const [qpayOn, setQpayOn] = useState(config.qpayEnabled);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(nextDisabled: Set<string>, nextQpayOn: boolean) {
    const prev = { disabled, qpayOn };
    setDisabled(nextDisabled);
    setQpayOn(nextQpayOn);
    setError(null);
    startTransition(async () => {
      const res = await updateBranchPaymentMethodsAction(config.branchId, {
        disabledAccountIds: [...nextDisabled],
        ...(config.qpayAvailable ? { qpayDisabled: !nextQpayOn } : {}),
      });
      if (!res.ok) {
        setDisabled(prev.disabled);
        setQpayOn(prev.qpayOn);
        setError(res.message ?? "Хадгалахад алдаа гарлаа.");
      }
    });
  }

  function toggleAccount(id: string, on: boolean) {
    const next = new Set(disabled);
    if (on) next.delete(id);
    else next.add(id);
    save(next, qpayOn);
  }

  const configurable = config.accounts.filter((a) => a.configurable);
  const cash = config.accounts.filter((a) => !a.configurable);
  const enabledCount = configurable.filter((a) => !disabled.has(a.id)).length + (config.qpayAvailable && qpayOn ? 1 : 0);
  const totalCount = configurable.length + (config.qpayAvailable ? 1 : 0);
  const locked = !canManage || pending;

  return (
    <section className={`${CARD} flex flex-col gap-3 p-5`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
          <h2 className="text-sm font-semibold text-[var(--oc-ink)]">Төлбөрийн аргууд</h2>
          <span className="text-xs leading-[17px] text-[var(--oc-muted3)]">
            Энэ салбарт ашиглах данс, POS, QPay. Унтраасан арга энэ салбарын төлбөр, касс, тооцоонд сонгогдохгүй — өмнөх бүртгэл өөрчлөгдөхгүй.
          </span>
        </div>
        {totalCount > 0 ? (
          <span className="font-plex-mono text-xs text-[var(--oc-muted3)]">
            {enabledCount}/{totalCount} идэвхтэй
          </span>
        ) : null}
      </div>

      {totalCount === 0 ? (
        <p className="text-sm text-[var(--oc-muted3)]">
          Данс, POS бүртгээгүй байна.{" "}
          {manageHref ? (
            <Link href={manageHref} className="font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]">
              Төлбөрийн арга нэмэх →
            </Link>
          ) : null}
        </p>
      ) : (
        <div className="flex flex-col divide-y divide-[var(--oc-line2)]">
          {config.qpayAvailable ? (
            <SwitchRow
              title="QPay"
              description="QR нэхэмжлэх үүсгэх"
              checked={qpayOn}
              disabled={locked}
              onChange={(on) => save(disabled, on)}
            />
          ) : null}
          {configurable.map((a) => {
            const hint = paymentAccountHint(a);
            return (
              <SwitchRow
                key={a.id}
                title={`${a.name}${a.isTest ? ` · ${TEST_BADGE}` : ""}`}
                description={[PAYMENT_ACCOUNT_TYPE_LABEL[a.type], hint].filter(Boolean).join(" · ")}
                checked={!disabled.has(a.id)}
                disabled={locked}
                onChange={(on) => toggleAccount(a.id, on)}
              />
            );
          })}
        </div>
      )}

      <p className="text-xs text-[var(--oc-muted3)]">
        {cash.length > 0 ? `«${cash.map((c) => c.name).join(", ")}» болон ` : "«Бэлэн» болон "}«Бусад» бүх салбарт үргэлж идэвхтэй.
        {!canManage ? " Өөрчлөхөд кассыг удирдах эрх хэрэгтэй." : ""}
      </p>
      {error ? (
        <p role="alert" className="text-xs text-red-500">
          {error}
        </p>
      ) : null}
    </section>
  );
}
