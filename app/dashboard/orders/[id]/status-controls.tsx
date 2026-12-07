"use client";

import { Fragment, type ReactNode, useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type OrderActionState,
  changeOrderStatusAction,
} from "@/app/_actions/orders";
import { ConfirmForm } from "@/app/_components/confirm-form";
import { useToast } from "@/app/_components/toast";
import { StatusChip } from "@/app/_components/status-chip";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE, type OrderStatus } from "@/lib/orders";

// Дизайн: 40px өндөр, 10px радиус, 14px текст. Гол шилжилт (Эхлүүлэх/Дуусгах) нь
// улаан primary, цуцлах нь чимээгүй outline (том ягаан блок биш).
const BTN_BASE =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] px-4 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const BTN_PRIMARY =
  "bg-[var(--oc-accent-fill)] font-semibold text-[var(--oc-on-accent)] hover:bg-[var(--oc-accent-fill-hi)] disabled:hover:bg-[var(--oc-accent-fill)]";
const BTN_SECONDARY =
  "border border-[var(--oc-line)] bg-[var(--oc-panel)] font-medium text-[var(--oc-ink)] hover:bg-[var(--oc-panel2)] disabled:hover:bg-[var(--oc-panel)]";
const BTN_DANGER_QUIET =
  "border border-[var(--oc-line)] bg-[var(--oc-panel)] font-medium text-[var(--oc-accent-text)] hover:border-[var(--oc-accent)]/40 hover:bg-[var(--oc-accent)]/[0.06] disabled:hover:border-[var(--oc-line)] disabled:hover:bg-[var(--oc-panel)]";

const STATUS_BTN_STYLE: Record<OrderStatus, string> = {
  SCHEDULED: BTN_SECONDARY,
  IN_PROGRESS: BTN_PRIMARY,
  COMPLETED: BTN_PRIMARY,
  CANCELLED: BTN_DANGER_QUIET,
};

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/** Шилжилт хориглогдсон шалтгаан — 12px саарал текст + анхааруулгын icon. */
function BlockedReason({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-snug text-[var(--oc-muted3)]">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-px shrink-0 text-[var(--oc-warn)]">
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        <path d="M12 9v4M12 17h.01" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

function BtnContent({ next }: { next: OrderStatus }) {
  return (
    <>
      {STATUS_BTN_LABEL[next]}
      {next === "IN_PROGRESS" || next === "COMPLETED" ? <ArrowIcon /> : null}
    </>
  );
}

const STATUS_BTN_LABEL: Record<OrderStatus, string> = {
  SCHEDULED: "Товлох",
  IN_PROGRESS: "Эхлүүлэх",
  COMPLETED: "Дуусгах",
  CANCELLED: "Цуцлах",
};

export function StatusControls({
  orderId,
  transitions,
  disabled,
  currentStatus,
  estimatedDurationMinutes,
  serviceItemDurationMinutes = null,
  completeBlockedReason = null,
  cancelBlockedReason = null,
  onChanged,
}: {
  orderId: string;
  transitions: OrderStatus[];
  disabled: boolean;
  currentStatus: OrderStatus;
  estimatedDurationMinutes: number | null;
  serviceItemDurationMinutes?: number | null;
  /** «Дуусгах» боломжгүй шалтгаан (дуусаагүй ажил, дутуу төлбөр) — сервер ч шалгана. */
  completeBlockedReason?: string | null;
  /** Set when a paid payment sits in a closed cash session (PAID_PAYMENT_LOCKED): cancel is disabled with this reason. */
  cancelBlockedReason?: string | null;
  /** @deprecated Товчууд үргэлж шууд харагдана; зөвхөн зөрчил гаргахгүйн тулд үлдсэн. */
  defaultExpanded?: boolean;
  /** Амжилттай шилжилтийн дараа (жагсаалтын modal-ыг хаахад). */
  onChanged?: () => void;
}) {
  const toast = useToast();
  const [state, formAction, pending] = useActionState<
    OrderActionState,
    FormData
  >(changeOrderStatusAction, null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmStart, setConfirmStart] = useState(false);
  const [startHours, setStartHours] = useState("");
  const [startMinutes, setStartMinutes] = useState("");

  // Үр дүнг toast-аар харуулна (нэг үр дүнг давхар харуулахгүй).
  const handled = useRef<OrderActionState>(null);
  useEffect(() => {
    if (!state || state === handled.current) return;
    handled.current = state;
    // Цуцлах амжилттай бол захиалга эцсийн төлөвт орох тул энэ компонент өөрөө
    // unmount болж диалог хаагдана — тусдаа хаах шаардлагагүй.
    if (state.ok) {
      toast.success(state.message ?? "Статус шинэчлэгдлээ.");
      onChanged?.();
    } else toast.error(state.message ?? "Алдаа гарлаа.");
  }, [state, toast, onChanged]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-[var(--oc-muted3)]">Одоогийн төлөв</span>
          <StatusChip tone={ORDER_STATUS_TONE[currentStatus]} pulse={currentStatus === "IN_PROGRESS"}>
            {ORDER_STATUS_LABEL[currentStatus]}
          </StatusChip>
        </div>

        <div className="flex flex-col gap-2">
            {transitions.map((next) =>
              // Цуцлах нь буцаах боломжгүй тул эхлээд диалогоор баталгаажуулна.
              next === "CANCELLED" ? (
          <Fragment key={next}>
          <button
            type="button"
            disabled={disabled || pending || Boolean(cancelBlockedReason)}
            title={cancelBlockedReason ?? undefined}
            onClick={() => setConfirmCancel(true)}
            className={`${BTN_BASE} ${STATUS_BTN_STYLE[next]}`}
          >
            <BtnContent next={next} />
          </button>
          {cancelBlockedReason ? <BlockedReason>{cancelBlockedReason}</BlockedReason> : null}
          </Fragment>
        ) : next === "IN_PROGRESS" &&
          estimatedDurationMinutes == null &&
          serviceItemDurationMinutes == null ? (
          // Тооцоолол алга бол ажлыг эхлүүлэхийн өмнө ойролцоо үргэлжлэх
          // хугацааг заавал асууна — эс бөгөөс энэ захиалга хугацаагүй ажлын
          // байрыг эзэлж, бага багтаамжтай салбарт бүх цаг захиалгыг хаадаг
          // (server: changeOrderStatusAction-ийн "duration" fieldError).
          <button
            key={next}
            type="button"
            disabled={disabled || pending}
            onClick={() => setConfirmStart(true)}
            className={`${BTN_BASE} ${STATUS_BTN_STYLE[next]}`}
          >
            <BtnContent next={next} />
          </button>
        ) : (
          <ConfirmForm
            key={next}
            action={formAction}
            enabled={next === "COMPLETED"}
            message="Энэ засварын хуудсыг дууссан гэж тэмдэглэх үү? Энэ үйлдлийг буцаах боломжгүй."
          >
            <input type="hidden" name="id" value={orderId} />
            <input type="hidden" name="status" value={next} />
            <button
              type="submit"
              disabled={disabled || pending || (next === "COMPLETED" && Boolean(completeBlockedReason))}
              title={next === "COMPLETED" ? completeBlockedReason ?? undefined : undefined}
              className={`${BTN_BASE} ${STATUS_BTN_STYLE[next]}`}
            >
              <BtnContent next={next} />
            </button>
            {next === "COMPLETED" && completeBlockedReason ? (
              <BlockedReason>{completeBlockedReason}</BlockedReason>
            ) : null}
          </ConfirmForm>
        ),
            )}
        </div>
      </div>

      {/* Portal → `.landing-ops` wrapper заавал (`--oc-*` token). z-[200+] —
          жагсаалтын «Төлөв өөрчлөх» Modal (z-110)-ийн дээр гарна. */}
      {confirmCancel && typeof document !== "undefined"
        ? createPortal(
            <div className="landing-ops">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Хаах"
                onClick={() => setConfirmCancel(false)}
                className="fixed inset-0 z-[200] cursor-default bg-black/60 backdrop-blur-sm"
              />
              <div
                role="alertdialog"
                aria-modal="true"
                className="fixed left-1/2 top-1/2 z-[210] w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)] p-5 shadow-2xl"
              >
                <div className="flex items-start gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--oc-accent)]/12 text-[var(--oc-accent-text)]">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                      <path d="M12 9v4M12 17h.01" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-[var(--oc-ink)]">Засварын хуудас цуцлах уу?</h3>
                    <p className="mt-1 text-sm text-[var(--oc-muted3)]">
                      Энэ үйлдлийг буцаах боломжгүй. Засварын хуудсыг цуцлахдаа итгэлтэй
                      байна уу?
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    disabled={pending}
                    className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 text-sm font-medium text-[var(--oc-ink)] transition-colors hover:bg-[var(--oc-panel2)] disabled:opacity-50"
                  >
                    Болих
                  </button>
                  <form action={formAction}>
                    <input type="hidden" name="id" value={orderId} />
                    <input type="hidden" name="status" value="CANCELLED" />
                    <button
                      type="submit"
                      disabled={pending}
                      className="inline-flex h-10 items-center justify-center rounded-[10px] bg-[var(--oc-accent-fill)] px-4 text-sm font-semibold text-[var(--oc-on-accent)] transition-colors hover:bg-[var(--oc-accent-fill-hi)] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {pending ? "Цуцалж байна..." : "Тийм, цуцлах"}
                    </button>
                  </form>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {confirmStart && typeof document !== "undefined"
        ? createPortal(
            <div className="landing-ops">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Хаах"
                onClick={() => setConfirmStart(false)}
                className="fixed inset-0 z-[200] cursor-default bg-black/60 backdrop-blur-sm"
              />
              <div
                role="alertdialog"
                aria-modal="true"
                className="fixed left-1/2 top-1/2 z-[210] w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)] p-5 shadow-2xl"
              >
                <div className="min-w-0">
                  <h3 className="font-semibold text-[var(--oc-ink)]">
                    Ойролцоо үргэлжлэх хугацаа
                  </h3>
                  <p className="mt-1 text-sm text-[var(--oc-muted3)]">
                    Энэ захиалгад хугацааны тооцоолол алга байна. Ажлын байрны
                    эзэмшлийг зөв тооцоолохын тулд ажлыг эхлүүлэхийн өмнө
                    ойролцоо хугацааг оруулна уу.
                  </p>
                </div>
                <form action={formAction} className="mt-4 flex flex-col gap-2">
                  <input type="hidden" name="id" value={orderId} />
                  <input type="hidden" name="status" value="IN_PROGRESS" />
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      name="durationHours"
                      min={0}
                      placeholder="Цаг"
                      value={startHours}
                      onChange={(e) => setStartHours(e.target.value)}
                      className="h-10 w-20 rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-3 font-plex-mono text-sm text-[var(--oc-ink)] placeholder:font-sans placeholder:text-[var(--oc-muted3)] outline-none focus:border-[var(--oc-accent)]/60"
                    />
                    <span className="text-sm text-[var(--oc-muted3)]">ц</span>
                    <input
                      type="number"
                      name="durationMinutes"
                      min={0}
                      max={59}
                      placeholder="Мин"
                      value={startMinutes}
                      onChange={(e) => setStartMinutes(e.target.value)}
                      className="h-10 w-20 rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-3 font-plex-mono text-sm text-[var(--oc-ink)] placeholder:font-sans placeholder:text-[var(--oc-muted3)] outline-none focus:border-[var(--oc-accent)]/60"
                    />
                    <span className="text-sm text-[var(--oc-muted3)]">мин</span>
                  </div>
                  {state?.fieldErrors?.duration ? (
                    <p className="text-xs text-[var(--oc-accent-text)]">{state.fieldErrors.duration}</p>
                  ) : null}
                  <div className="mt-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmStart(false)}
                      disabled={pending}
                      className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 text-sm font-medium text-[var(--oc-ink)] transition-colors hover:bg-[var(--oc-panel2)] disabled:opacity-50"
                    >
                      Болих
                    </button>
                    <button
                      type="submit"
                      disabled={pending}
                      className="inline-flex h-10 items-center justify-center rounded-[10px] bg-[var(--oc-accent-fill)] px-4 text-sm font-semibold text-[var(--oc-on-accent)] transition-colors hover:bg-[var(--oc-accent-fill-hi)] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {pending ? "Эхлүүлж байна..." : "Эхлүүлэх"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
