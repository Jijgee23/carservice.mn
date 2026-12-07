"use client";

import { CASH_SESSION_ENTRY_LOCKED_MESSAGE } from "@/lib/cash/locked-copy";
import { useActionState, useEffect, useRef, useState } from "react";
import {
  recordOrderPaymentAction,
  reverseOrderPaymentAction,
  type OrderPaymentActionState,
} from "@/app/_actions/order-payments";
import Link from "next/link";
import { ConfirmationDialog } from "@/app/_components/confirm-form";
import { NO_OPEN_SESSION_REASON, NoOpenSessionNotice } from "../../cash/session-warning";
import { PaymentMethodModal, choiceBankValue, type PaymentAccountOption, type PaymentChoice } from "../../_components/payment-method-modal";
import { QPayPanel, type PendingOrderPayment } from "./qpay-widget";
import {
  ORDER_PAYMENT_METHOD_LABEL,
  ORDER_PAYMENT_STATUS_LABEL,
  formatTugrik,
} from "@/lib/orders";

// Захиалгын мөрд plain string-ээр дамжина (Decimal/Date биш).
export type OrderPaymentRow = {
  id: string;
  amount: string;
  method: string;
  status: string;
  createdAt: string; // ISO
  bankId: string | null;
  bankLabel: string | null;
  settlementId?: string | null; // «Нэгдсэн тооцоо» — буцаах боломжгүй
  locked?: boolean; // хаагдсан ээлжийн гүйлгээ — буцаах боломжгүй (CASH_SESSION_ENTRY_LOCKED)
};

const SETTLEMENT_LOCKED_HINT = "Нэгдсэн тооцооны төлбөрийг тооцоогоор нь цуцална уу.";
const CLOSED_SESSION_LOCKED_HINT = CASH_SESSION_ENTRY_LOCKED_MESSAGE;

// Дизайн: 40px өндөр, 10px радиус, 14px текст. QPay — бараан (ink) дүүргэлттэй,
// бэлэн/карт — secondary outline.
const PAY_BTN_BASE =
  "inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-[10px] px-2.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const PAY_BTN_INK =
  "bg-[var(--oc-ink)] font-semibold text-[var(--oc-panel)] hover:opacity-90 disabled:hover:opacity-50";
const PAY_BTN_SECONDARY =
  "border border-[var(--oc-line)] bg-[var(--oc-panel)] font-medium text-[var(--oc-ink)] hover:bg-[var(--oc-panel2)] disabled:hover:bg-[var(--oc-panel)]";

function QrIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3M21 14v.01M14 21h.01M17 21h4v-4" />
    </svg>
  );
}

function CashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  );
}

function ReverseButton({ orderId, payment, sessionOpen }: { orderId: string; payment: OrderPaymentRow; sessionOpen: boolean }) {
  const [state, formAction, pending] = useActionState<OrderPaymentActionState, FormData>(
    reverseOrderPaymentAction,
    null,
  );
  // Төлбөр буцаах нь кассын бүртгэл, үлдэгдлийг өөрчилдөг санхүүгийн үйлдэл тул
  // илгээхээс өмнө заавал баталгаажуулна (WCAG 3.3.4; UI/UX аудит Z-02).
  const [confirmOpen, setConfirmOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const confirmedRef = useRef(false);
  const sessionLocked = Boolean(payment.locked);
  const methodLabel = ORDER_PAYMENT_METHOD_LABEL[payment.method] ?? payment.method;
  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={(e) => {
        if (confirmedRef.current) {
          confirmedRef.current = false;
          return;
        }
        e.preventDefault();
        setConfirmOpen(true);
      }}
      className="shrink-0 flex flex-col items-end"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="paymentId" value={payment.id} />
      <button
        type="submit"
        disabled={sessionLocked || pending || !sessionOpen}
        title={sessionLocked ? CLOSED_SESSION_LOCKED_HINT : !sessionOpen ? NO_OPEN_SESSION_REASON : "Төлбөрийн бүртгэлийг буцаах"}
        className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--oc-muted3)] transition-colors hover:bg-[var(--oc-panel2)] hover:text-[var(--oc-accent-text)] disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-[var(--oc-muted3)]"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 7v6h6" />
          <path d="M3 13a9 9 0 1 0 3-7.7L3 8" />
        </svg>
        {pending ? "Буцааж байна…" : "Цуцлах"}
      </button>
      <ConfirmationDialog
        open={confirmOpen}
        title="Төлбөр буцаах уу?"
        message={`${formatTugrik(payment.amount)} (${methodLabel}) төлбөрийн бүртгэлийг цуцална. Кассын бүртгэл болон захиалгын үлдэгдэл өөрчлөгдөнө.`}
        confirmLabel="Тийм, буцаах"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          confirmedRef.current = true;
          setConfirmOpen(false);
          formRef.current?.requestSubmit();
        }}
      />
      {sessionLocked ? (
        <span className="max-w-[14rem] text-right text-[10px] text-[var(--oc-muted3)]">{CLOSED_SESSION_LOCKED_HINT}</span>
      ) : !sessionOpen ? (
        <NoOpenSessionNotice className="max-w-[14rem] text-right" />
      ) : state && !state.ok && state.message ? (
        <span role="alert" className="max-w-[14rem] text-right text-xs text-[var(--oc-accent-text)]">{state.message}</span>
      ) : null}
    </form>
  );
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

// order-items.tsx-тэй адил шалтгаанаар Intl.toLocaleString("mn-MN")
// ашиглахгүй (client/server ICU ялгаатай бол hydration mismatch).
function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function OrderPaymentsList({
  orderId,
  payments,
  remaining,
  canRecord,
  canReverse,
  banks,
  canManageAccounts = false,
  cashSessionOpen,
  qpayAvailable,
  qpayConfigured,
  pendingQPay,
  show = "all",
}: {
  /** "actions" — зөвхөн бүртгэх товч (баруун самбар), "rows" — зөвхөн гүйлгээний жагсаалт («Төлбөр» таб). */
  show?: "all" | "actions" | "rows";
  orderId: string;
  payments: OrderPaymentRow[];
  remaining: string;
  canRecord: boolean;
  canReverse: boolean;
  /** Идэвхтэй банкууд (picker-д). */
  banks: PaymentAccountOption[];
  /** cash.manage: the empty picker links to /dashboard/payment_methods. */
  canManageAccounts?: boolean;
  /** Whether the order's branch has an open cash session; when false, record/QPay/reverse are disabled. */
  cashSessionOpen: boolean;
  /** QPay сонголтыг (modal-д) гаргах эсэх — эрх + төлөгдөөгүй төлөвөөс хамаарна. */
  qpayAvailable: boolean;
  qpayConfigured: boolean;
  /** Хүлээгдэж буй QPay нэхэмжлэл (байвал QR самбарт харуулна). */
  pendingQPay: PendingOrderPayment | null;
}) {

  const remainingNum = Number.parseFloat(remaining);
  const hasRemaining = Number.isFinite(remainingNum) && remainingNum > 0;

  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitial, setModalInitial] = useState<PaymentChoice | undefined>(undefined);
  const [lastChange, setLastChange] = useState<string | null>(null);

  // Шинэ QPay нэхэмжлэл үүсэх бүрд (QR үүсгэсний дараа) modal-ийг QPay дээр нь нээнэ.
  const seenQPayId = useRef<string | null>(pendingQPay?.id ?? null);
  useEffect(() => {
    if (pendingQPay && pendingQPay.id !== seenQPayId.current) {
      seenQPayId.current = pendingQPay.id;
      setModalInitial({ method: "QPAY", bank: "" });
      setModalOpen(true);
    }
  }, [pendingQPay]);

  function openModal() {
    setModalInitial(pendingQPay && qpayAvailable ? { method: "QPAY", bank: "" } : undefined);
    setModalOpen(true);
  }

  // Дизайны 2 товчтой grid: QPay → modal QPay дээр, «Бэлэн / карт» → modal
  // анхдагч (бэлэн) мөрөн дээр. Аль нэг нь л боломжтой бол openModal-ийн хуучин
  // нэг товч хэвээр (бүтэн өргөнөөр).
  function openQPay() {
    setModalInitial({ method: "QPAY", bank: "" });
    setModalOpen(true);
  }
  function openRecord() {
    setModalInitial(undefined);
    setModalOpen(true);
  }

  const canRecordRemaining = canRecord && hasRemaining;
  const entryDisabled = !cashSessionOpen && !pendingQPay;

  // Урьдчилан хэвээр байсан recordOrderPaymentAction-ийг ижил payload-оор
  // (orderId, method, amount, bank) дуудна; серверийн алдааг modal-д буцаана.
  async function recordPayment(choice: PaymentChoice, amount: string) {
    const fd = new FormData();
    fd.set("orderId", orderId);
    fd.set("method", choice.method);
    fd.set("amount", amount);
    if (choiceBankValue(choice)) fd.set("bank", choiceBankValue(choice));
    const res = await recordOrderPaymentAction(null, fd);
    if (res?.ok) {
      setLastChange(res.change ?? null);
      return { ok: true };
    }
    return { ok: false, message: res?.message };
  }

  return (
    <div className="flex flex-col gap-3">
      {show === "rows" && payments.length === 0 ? (
        <p className="text-sm text-[var(--oc-muted3)]">Төлбөр бүртгэгдээгүй байна.</p>
      ) : null}
      {show !== "actions" && payments.length > 0 ? (
        <ul className="flex flex-col text-sm">
          {payments.map((p) => {
            const cancelled = p.status === "CANCELLED";
            return (
              <li
                key={p.id}
                className={`flex items-start justify-between gap-3 border-t border-[var(--oc-line2)] py-2.5 first:border-t-0 first:pt-0 ${cancelled ? "opacity-55" : ""}`}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[var(--oc-ink)]">
                    {ORDER_PAYMENT_METHOD_LABEL[p.method] ?? p.method}
                    {p.bankLabel ? <span className="text-[var(--oc-muted3)]"> · {p.bankLabel}</span> : null}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--oc-muted3)]">
                    <span className="whitespace-nowrap font-plex-mono">{fmtDateTime(p.createdAt)}</span>
                    {p.settlementId ? (
                      <Link
                        href={`/dashboard/cash/settlements/${p.settlementId}`}
                        className="shrink-0 text-[var(--oc-accent-text)] transition-colors hover:text-[var(--oc-ink)]"
                      >
                        Нэгдсэн тооцоо
                      </Link>
                    ) : null}
                    {cancelled ? <span className="shrink-0">· {ORDER_PAYMENT_STATUS_LABEL.CANCELLED}</span> : null}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span
                    className={`font-plex-mono font-medium tabular-nums ${cancelled ? "text-[var(--oc-muted3)] line-through" : "text-[var(--oc-ink)]"}`}
                  >
                    {formatTugrik(p.amount)}
                  </span>
                  {canReverse && p.status === "PAID" ? (
                    p.settlementId ? (
                      <span className="max-w-[14rem] text-right text-[10px] text-[var(--oc-muted3)]">{SETTLEMENT_LOCKED_HINT}</span>
                    ) : (
                      <ReverseButton orderId={orderId} payment={p} sessionOpen={cashSessionOpen} />
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {show !== "rows" && lastChange ? (
        <p role="status" className="text-xs font-semibold text-[var(--oc-ok)]">Хариулт өгөх: {formatTugrik(lastChange)}</p>
      ) : null}

      {show !== "rows" && (canRecordRemaining || qpayAvailable) ? (
        <div className="flex flex-col gap-2">
          {canRecordRemaining && qpayAvailable ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={openQPay}
                disabled={entryDisabled}
                title={entryDisabled ? NO_OPEN_SESSION_REASON : "QPay-ээр төлөх"}
                className={`${PAY_BTN_BASE} ${PAY_BTN_INK}`}
              >
                <QrIcon />
                QPay
              </button>
              <button
                type="button"
                onClick={openRecord}
                disabled={entryDisabled}
                title={entryDisabled ? NO_OPEN_SESSION_REASON : "Төлбөр бүртгэх"}
                className={`${PAY_BTN_BASE} ${PAY_BTN_SECONDARY}`}
              >
                <CashIcon />
                Бэлэн / карт
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={openModal}
              disabled={entryDisabled}
              title={entryDisabled ? NO_OPEN_SESSION_REASON : undefined}
              className={`${PAY_BTN_BASE} ${PAY_BTN_INK}`}
            >
              {canRecordRemaining ? <CashIcon /> : <QrIcon />}
              {canRecordRemaining ? "Төлбөр бүртгэх" : "QPay-ээр төлөх"}
            </button>
          )}
          {pendingQPay && qpayAvailable ? (
            <p className="text-xs text-[var(--oc-muted3)]">
              QPay төлбөр хүлээгдэж байна: <span className="font-plex-mono">{formatTugrik(pendingQPay.amount)}</span>
            </p>
          ) : null}
          {entryDisabled ? <NoOpenSessionNotice /> : null}
          <PaymentMethodModal
            mode="full"
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title={`Төлбөр бүртгэх · Үлдэгдэл ${formatTugrik(remaining)}`}
            banks={banks}
            canManageAccounts={canManageAccounts}
            includeQpay={qpayAvailable}
            qpayOnly={!canRecordRemaining}
            initial={modalInitial}
            defaultAmount={remaining}
            changeBase={remainingNum}
            onRecord={recordPayment}
            recordBlockedNotice={!cashSessionOpen ? <NoOpenSessionNotice /> : undefined}
            qpayPanel={
              <QPayPanel
                orderId={orderId}
                qpayConfigured={qpayConfigured}
                pending={pendingQPay}
                remaining={remaining}
                sessionClosed={!cashSessionOpen}
              />
            }
          />
        </div>
      ) : null}
    </div>
  );
}
