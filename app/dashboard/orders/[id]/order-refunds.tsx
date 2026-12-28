"use client";

import { useState, useTransition } from "react";
import { createOrderRefundAction, voidOrderRefundAction } from "@/app/_actions/order-refunds";
import { ConfirmationDialog } from "@/app/_components/confirm-form";
import { Btn } from "@/app/_components/landing-ops-ui";
import { Modal } from "@/app/_components/modal";
import { CASH_SESSION_ENTRY_LOCKED_MESSAGE } from "@/lib/cash/locked-copy";
import { formatPriceInput, formatTugrik, liveFormatPriceInput } from "@/lib/orders";
import type { SerializedRefund } from "@/lib/orders/order-refund-commands";
import { NO_OPEN_SESSION_REASON } from "../../cash/session-warning";
import {
  PaymentMethodModal,
  choiceBankValue,
  paymentChoiceSummary,
  type PaymentAccountOption,
  type PaymentChoice,
} from "../../_components/payment-method-modal";

/**
 * «Төлбөр» таб → Буцаалт: үйлчлүүлэгчид мөнгө буцаасныг бүртгэх (cash.manage). Анхны төлбөр хэвээр үлдэж, буцаалт
 * кассын нээлттэй ээлжид «Төлбөрийн буцаалт» зарлага болно. Захиалгын төлбөрийн төлөв өөрчлөгдөхгүй.
 */
export function OrderRefunds({
  orderId,
  refunds,
  refundable,
  canRefund,
  cashSessionOpen,
  banks,
}: {
  orderId: string;
  refunds: SerializedRefund[];
  /** Буцааж болох үлдэгдэл (PAID − идэвхтэй буцаалт). */
  refundable: string;
  canRefund: boolean;
  cashSessionOpen: boolean;
  /** Захиалгын салбарт идэвхтэй төлбөрийн аргууд. */
  banks: PaymentAccountOption[];
}) {
  const [open, setOpen] = useState(false);
  const refundableNum = Number.parseFloat(refundable);
  const hasRefundable = Number.isFinite(refundableNum) && refundableNum > 0;
  if (refunds.length === 0 && !(canRefund && hasRefundable)) return null;

  return (
    <div className="border-t border-[var(--oc-line2)] pt-3.5">
      <div className="mb-2 flex items-center gap-2">
        <div className="flex-1 font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">Буцаалт</div>
        {canRefund && hasRefundable ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={!cashSessionOpen}
            title={cashSessionOpen ? `Буцааж болох: ${formatTugrik(refundable)}` : NO_OPEN_SESSION_REASON}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--oc-line2)] px-2 text-xs font-medium text-[var(--oc-ink2)] transition-colors hover:bg-[var(--oc-panel2)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            ↩ Буцаалт бүртгэх
          </button>
        ) : null}
      </div>
      {refunds.length === 0 ? (
        <p className="text-xs text-[var(--oc-muted3)]">Буцаалт бүртгэгдээгүй.</p>
      ) : (
        <ul className="flex flex-col text-sm">
          {refunds.map((r) => (
            <RefundRow key={r.id} orderId={orderId} refund={r} canVoid={canRefund} sessionOpen={cashSessionOpen} />
          ))}
        </ul>
      )}
      {open ? (
        <RefundDialog orderId={orderId} refundable={refundable} banks={banks} onClose={() => setOpen(false)} />
      ) : null}
    </div>
  );
}

function RefundRow({ orderId, refund, canVoid, sessionOpen }: { orderId: string; refund: SerializedRefund; canVoid: boolean; sessionOpen: boolean }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const voided = Boolean(refund.voidedAt);
  const when = new Date(refund.createdAt).toLocaleString("mn-MN", { timeZone: "Asia/Ulaanbaatar", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <li className={`flex items-start gap-3 border-b border-[var(--oc-line2)] py-2 last:border-0 ${voided ? "opacity-60" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className={`font-plex-mono font-semibold text-[var(--oc-ink)] ${voided ? "line-through" : ""}`}>−{formatTugrik(refund.amount)}</span>
          <span className="text-xs text-[var(--oc-muted2)]">
            {refund.methodLabel}
            {refund.bankLabel ? ` · ${refund.bankLabel}` : ""}
          </span>
          {voided ? <span className="text-xs text-[var(--oc-muted3)]">Хүчингүй</span> : null}
        </div>
        <div className="truncate text-xs text-[var(--oc-muted3)]" title={refund.reason}>
          {refund.reason} · {when}
          {refund.createdBy?.name ? ` · ${refund.createdBy.name}` : ""}
        </div>
        {error ? <p role="alert" className="mt-1 text-xs text-red-500">{error}</p> : null}
      </div>
      {canVoid && !voided ? (
        <>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={pending || refund.locked || !sessionOpen}
            title={refund.locked ? CASH_SESSION_ENTRY_LOCKED_MESSAGE : !sessionOpen ? NO_OPEN_SESSION_REASON : "Алдаатай буцаалтыг хүчингүй болгох"}
            className="shrink-0 rounded-md px-1.5 text-xs text-[var(--oc-muted3)] hover:bg-[var(--oc-panel2)] hover:text-[var(--oc-accent-text)] disabled:opacity-50 disabled:hover:bg-transparent"
          >
            {pending ? "…" : "Хүчингүй"}
          </button>
          <ConfirmationDialog
            open={confirmOpen}
            title="Буцаалтыг хүчингүй болгох уу?"
            message={`${formatTugrik(refund.amount)} буцаалтын бүртгэл болон кассын зарлагыг хүчингүй болгоно. Мөнгийг бодитоор буцаасан бол хүчингүй болгохгүй.`}
            confirmLabel="Хүчингүй болгох"
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => {
              setConfirmOpen(false);
              setError(null);
              startTransition(async () => {
                const res = await voidOrderRefundAction(orderId, refund.id);
                if (!res?.ok) setError(res?.message ?? "Алдаа гарлаа.");
              });
            }}
          />
        </>
      ) : null}
    </li>
  );
}

function RefundDialog({ orderId, refundable, banks, onClose }: { orderId: string; refundable: string; banks: PaymentAccountOption[]; onClose: () => void }) {
  const [amount, setAmount] = useState(formatPriceInput(refundable));
  const [choice, setChoice] = useState<PaymentChoice>({ method: "CASH", bank: "" });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    startTransition(async () => {
      const res = await createOrderRefundAction(orderId, {
        amount: amount.replace(/[\s,]/g, ""),
        method: choice.method,
        bankId: choiceBankValue(choice) || undefined,
        reason,
      });
      if (res?.ok) onClose();
      else {
        setError(res?.message ?? "Алдаа гарлаа.");
        setFieldErrors(res?.fieldErrors ?? {});
      }
    });
  }

  return (
    <Modal open onClose={onClose} title="Төлбөр буцаах">
      <form onSubmit={submit} className="flex flex-col gap-3 p-5">
        <p className="text-xs text-[var(--oc-muted3)]">
          Үйлчлүүлэгчид буцааж өгсөн мөнгийг бүртгэнэ. Кассын нээлттэй ээлжид «Төлбөрийн буцаалт» зарлага болж орох ба анхны төлбөр,
          захиалгын төлбөрийн төлөв өөрчлөгдөхгүй. Буцааж болох: <b className="text-[var(--oc-ink2)]">{formatTugrik(refundable)}</b>
        </p>
        <label className="flex flex-col gap-1 text-xs text-[var(--oc-muted2)]">
          Дүн
          <input
            inputMode="numeric"
            required
            value={amount}
            onChange={(e) => setAmount(liveFormatPriceInput(e.target.value))}
            className="compact-input w-full font-plex-mono"
          />
          {fieldErrors.amount ? <span className="text-red-500">{fieldErrors.amount}</span> : null}
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--oc-muted2)]">
          Буцаасан арга
          <button type="button" onClick={() => setPickerOpen(true)} className="compact-input w-full text-left">
            {paymentChoiceSummary(choice, banks)}
          </button>
          {fieldErrors.bank || fieldErrors.method ? <span className="text-red-500">{fieldErrors.bank ?? fieldErrors.method}</span> : null}
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--oc-muted2)]">
          Шалтгаан
          <textarea
            required
            minLength={2}
            maxLength={500}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Жишээ: ажлын чанарт гомдол, давхар төлсөн"
            className="compact-input w-full"
          />
          {fieldErrors.reason ? <span className="text-red-500">{fieldErrors.reason}</span> : null}
        </label>
        {error ? <p role="alert" className="text-xs text-red-500">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Btn type="button" variant="ghost" onClick={onClose}>
            Болих
          </Btn>
          <Btn type="submit" disabled={pending}>
            {pending ? "Бүртгэж байна…" : "Буцаалт бүртгэх"}
          </Btn>
        </div>
      </form>
      <PaymentMethodModal
        mode="picker"
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Буцаасан арга"
        banks={banks}
        includeQpay={false}
        initial={choice}
        onConfirm={(c) => {
          setChoice(c);
          setPickerOpen(false);
        }}
      />
    </Modal>
  );
}
