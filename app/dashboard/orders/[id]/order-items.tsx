"use client";

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  cancelOrderItemAction,
  changeOrderItemPriceAction,
  changeOrderItemStatusAction,
  setOrderItemAssigneeAction,
} from "@/app/_actions/orders";
import { ConfirmForm } from "@/app/_components/confirm-form";
import { useOptionalToast } from "@/app/_components/toast";
import { ItemStatusMenu } from "./item-status-menu";
import {
  ITEM_KIND_LABEL,
  SERVICE_ITEM_STATUSES,
  SERVICE_ITEM_STATUS_BADGE,
  SERVICE_ITEM_STATUS_LABEL,
  canChangeServiceItemStatus,
  formatPriceInput,
  formatTugrik,
  isServiceItemCancellable,
  liveFormatPriceInput,
  type ItemKind,
  type ServiceItemStatus,
} from "@/lib/orders";

const COMPLETED_LOCKED_REASON = "Дууссан ажлыг засах боломжгүй.";
const DIAGNOSTIC_REPORT_LINKED_REASON = "Оношилгоо бөглөгдсөн тул явцыг буцаах боломжгүй.";

// Цуцлахаас бусад бүх явц — чөлөөтэй сонгож болно.
const CHANGEABLE_STATUSES = SERVICE_ITEM_STATUSES.filter(
  (s) => s !== "CANCELLED",
);

// Засварын хуудасны мөр — серверээс plain string-ээр дамжина (Decimal биш).
export type OrderItemLite = {
  id: string;
  kind: string;
  description: string;
  quantity: string;
  unitPrice: string;
  total: string;
  status: string;
  cancelledAt: string | null;
  cancelledByName: string | null;
  diagnosticReportId: string | null;
  /** "item" горимд: мөрийн засварчин (null = толгойн мастер). */
  assignedToId?: string | null;
  assignedToName?: string | null;
};

/** "item" горим (ажил бүрт засварчин) — мөр бүрт засварчин харуулж/сонгуулна. */
export type ItemAssignmentConfig = {
  technicians: Array<{ id: string; name: string }>;
  /** orders.assign эрхтэй — хэнийг ч оноож/сольж болно. */
  canAssign: boolean;
  currentUserId: string;
  /** Мөрөнд засварчин сонгоогүй үед тооцогдох толгойн мастер. */
  fallbackName: string | null;
  /** Хуудсыг бүхэлд нь засах эрхгүй ч өөрийн мөрийн явцыг өөрчлөх эрхтэй (мөрийн засварчин). */
  canChangeOwnStatus: boolean;
};

// Харуулах дараалал: Ажил → Оношилгоо → Сэлбэг → Хураамж
const KIND_ORDER: ItemKind[] = ["LABOR", "DIAGNOSTIC", "PART", "FEE"];

function qtyText(q: string): string {
  const n = Number.parseFloat(q);
  return Number.isFinite(n) ? n.toLocaleString("mn-MN") : q;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

// Intl.toLocaleString("mn-MN") ашиглахгүй — зарим орчинд (client дээр
// mn-MN locale өгөгдөл байхгүй бол) server/client өөр форматтай гарч
// hydration mismatch өгдөг. Гараар форматлавал аль ч орчинд ижил байна.
function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Үйлчилгээний мөрүүдийг төрлөөр нь tab болгож харуулна. "Бүгд" tab дээр
 * төрөл тус бүрийн жижиг гарчигтайгаар, тодорхой tab дээр зөвхөн тухайн
 * төрлийн мөрүүдийг харуулна. Доор төрөл бүрийн дэд дүн + нийт дүн.
 * Мөр бүр явцтай (хүлээгдэж буй/эхэлсэн/дууссан/цуцлагдсан) — цуцлагдсан мөр
 * УСТГАГДАХГҮЙ, харагдана (харин дүнд орохгүй) — цуцалсан хүн/огноог хадгална.
 */
export function OrderItems({
  items,
  orderId,
  canEdit,
  canChangeStatus,
  canChangePrice,
  canViewHistory,
  orderStarted,
  paymentLocked = false,
  assignment = null,
}: {
  items: OrderItemLite[];
  orderId: string;
  canEdit: boolean;
  canChangeStatus: boolean;
  canChangePrice: boolean;
  canViewHistory: boolean;
  orderStarted: boolean;
  /** Төлөгдсөн төлбөртэй — үнэ засах, мөр цуцлахыг хаана (сервер ч хориглоно). */
  paymentLocked?: boolean;
  /** "item" горимд л дамжуулна. */
  assignment?: ItemAssignmentConfig | null;
}) {
  // Мөрийн засварчин хуудсыг засах эрхгүй ч өөрийн мөрийн явцыг өөрчилнө.
  const canChangeRowStatus = (it: OrderItemLite) =>
    canChangeStatus ||
    Boolean(assignment?.canChangeOwnStatus && it.assignedToId === assignment.currentUserId);
  const showActionColumn = canEdit || canChangeStatus || items.some(canChangeRowStatus);
  const cancelledCount = items.filter((i) => i.status === "CANCELLED").length;
  const [showHistory, setShowHistory] = useState(false);
  // Цуцлагдсан ажил/оношилгоо/сэлбэгийг шууд харуулахгүй — эрхтэй хэрэглэгч
  // "Түүх" товч дарсан үед л жагсаалтад орно.
  const visibleItems =
    showHistory && canViewHistory
      ? items
      : items.filter((i) => i.status !== "CANCELLED");
  const groups = KIND_ORDER.map((kind) => {
    const list = visibleItems.filter((i) => i.kind === kind);
    const subtotal = list.reduce(
      (acc, i) =>
        acc + (i.status === "CANCELLED" ? 0 : Number.parseFloat(i.total) || 0),
      0,
    );
    return { kind, items: list, subtotal };
  }).filter((g) => g.items.length > 0);

  const grandTotal = groups.reduce((acc, g) => acc + g.subtotal, 0);

  const [tab, setTab] = useState<ItemKind | "ALL">("ALL");
  // Идэвхтэй tab байхгүй болсон бол (мөр устгасны дараа) "Бүгд" рүү унана.
  const tabExists = tab === "ALL" || groups.some((g) => g.kind === tab);
  const activeTab = tabExists ? tab : "ALL";
  const visibleGroups =
    activeTab === "ALL" ? groups : groups.filter((g) => g.kind === activeTab);

  const colCount = showActionColumn ? 6 : 5;
  const thBase =
    "px-2.5 py-2 font-plex-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--oc-muted3)] border-b border-[var(--oc-line2)]";

  return (
    <div>
      {/* Tabs */}
      <div className="flex items-center gap-1.5 px-[22px] py-3 border-b border-[var(--oc-line2)] overflow-x-auto">
        <TabButton
          active={activeTab === "ALL"}
          onClick={() => setTab("ALL")}
          label="Бүгд"
          count={visibleItems.length}
        />
        {groups.map((g) => (
          <TabButton
            key={g.kind}
            active={activeTab === g.kind}
            onClick={() => setTab(g.kind)}
            label={ITEM_KIND_LABEL[g.kind]}
            count={g.items.length}
          />
        ))}
        {canViewHistory && cancelledCount > 0 ? (
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-pressed={showHistory}
            title={
              showHistory
                ? "Цуцлагдсан мөрүүдийг нуух"
                : "Цуцлагдсан мөрүүдийг харах"
            }
            className={`ml-auto shrink-0 inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${showHistory
              ? "border-red-500/30 bg-red-500/15 text-red-400 light:bg-red-100 light:text-red-700"
              : "border-[var(--oc-line)] text-[var(--oc-muted3)] hover:text-[var(--oc-ink)] hover:bg-[var(--oc-panel2)]"
              }`}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7" />
              <path d="M3 4v5h5" />
              <path d="M12 7v5l3 3" />
            </svg>
            Түүх
            <span className="font-plex-mono tabular-nums text-xs opacity-70">
              {cancelledCount}
            </span>
          </button>
        ) : null}
      </div>

      {paymentLocked && (canEdit || canChangePrice) ? (
        <p className="px-[22px] py-2 text-xs text-sky-400/90 light:text-sky-700 border-b border-[var(--oc-line2)]">
          Төлбөр төлөгдсөн тул мөрийн үнэ засах, мөр цуцлах боломжгүй. Өөрчлөх бол эхлээд төлбөрийг буцаана уу.
        </p>
      ) : null}

      {items.some((i) => i.status === "COMPLETED") && (canEdit || canChangeStatus || canChangePrice) ? (
        <p className="px-[22px] py-2 text-xs text-[var(--oc-muted3)] border-b border-[var(--oc-line2)]">
          Дууссан ажлыг засах, цуцлах боломжгүй (явцыг буцааж болно, бөглөгдсөн оношилгооноос бусад). Алдааг засахын тулд шинэ мөр нэмнэ үү.
        </p>
      ) : null}

      {/* Мөрүүд — Нэр / Төрөл / Тоо / Нэгж үнэ / Дүн / үйлдэл */}
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className={`${thBase} text-left pl-[22px]`}>Нэр</th>
            <th className={`${thBase} hidden sm:table-cell text-left w-28`}>Төрөл</th>
            <th className={`${thBase} hidden sm:table-cell text-right w-16`}>
              Тоо
            </th>
            <th className={`${thBase} hidden sm:table-cell text-right w-32`}>
              Нэгж үнэ
            </th>
            <th className={`${thBase} text-right w-32 ${showActionColumn ? "" : "pr-[22px]"}`}>Дүн</th>
            {showActionColumn ? (
              <th className={`${thBase} w-44 pr-[22px]`} aria-label="Үйлдэл" />
            ) : null}
          </tr>
        </thead>
        <tbody>
          {visibleGroups.map((g) => (
            <Fragment key={g.kind}>
              {activeTab === "ALL" ? (
                /* Бүлгийн гарчиг — нам гүм саарал зурвас, дэд дүнтэй. */
                <tr className="bg-[var(--oc-panel2)]">
                  {/* Утсан дээр Төрөл/Тоо/Нэгж үнэ нуугддаг тул colSpan-ыг тусад нь —
                      эс бөгөөс хоосон багана нэмэгдэж хүснэгт өргөсдөг. */}
                  {[
                    { span: colCount, cls: "hidden sm:table-cell" },
                    { span: colCount - 3, cls: "sm:hidden" },
                  ].map(({ span, cls }) => (
                    <td
                      key={cls}
                      colSpan={span}
                      className={`${cls} px-[22px] py-1.5 border-b border-[var(--oc-line2)]`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-plex-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--oc-muted3)]">
                          {ITEM_KIND_LABEL[g.kind]} · {g.items.length}
                        </span>
                        {/* Утсан дээр хүснэгт хэвтээ гүйлгэгддэг тул дэд дүн тасардаг — мөр бүрийн
                            дүн ба нийт дүн харагдах тул энд нууна. */}
                        {cls === "sm:hidden" ? null : (
                          <span className="ml-auto font-plex-mono text-[11px] font-medium text-[var(--oc-muted3)] tabular-nums">
                            {formatTugrik(g.subtotal)}
                          </span>
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
              ) : null}
              {g.items.map((it) => {
                const status = it.status as ServiceItemStatus;
                const cancelled = status === "CANCELLED";
                // Дууссан ажил түгжигдсэн — засах/цуцлахыг сервер ч хориглоно. Явцыг
                // буцааж болно, харин тайлантай оношилгооны мөрийг буцаахгүй.
                const completedLocked = status === "COMPLETED";
                const statusLocked =
                  completedLocked && it.kind === "DIAGNOSTIC" && !!it.diagnosticReportId;
                const needsReport =
                  it.kind === "DIAGNOSTIC" && !it.diagnosticReportId;
                const rowStatuses = needsReport
                  ? CHANGEABLE_STATUSES.filter((s) => s !== "COMPLETED")
                  : CHANGEABLE_STATUSES;
                const showStatusBadge = g.kind !== "PART" || cancelled;
                const rowCanChangeStatus = canChangeRowStatus(it);
                return (
                  <tr
                    key={it.id}
                    className="align-middle transition-colors hover:bg-[var(--oc-panel2)]/50"
                  >
                    <td
                      className={`pl-[22px] pr-2.5 py-3 border-b border-[var(--oc-line2)] ${cancelled ? "opacity-50" : ""}`}
                    >
                      <div
                        className={`font-medium text-[var(--oc-ink)] ${cancelled ? "line-through decoration-[var(--oc-muted3)]" : ""}`}
                      >
                        {it.description}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--oc-muted3)]">
                        {/* Нарийн дэлгэцэд төрөл, тоо×үнэ нэрийн доор */}
                        <KindTag kind={g.kind} className="sm:hidden" />
                        <span className="sm:hidden font-plex-mono tabular-nums">
                          {qtyText(it.quantity)} × {formatTugrik(it.unitPrice)}
                        </span>
                        {showStatusBadge ? (
                          <span
                            className={`shrink-0 font-plex-mono text-[10px] px-1.5 py-0.5 rounded-full ${SERVICE_ITEM_STATUS_BADGE[status]}`}
                          >
                            {SERVICE_ITEM_STATUS_LABEL[status]}
                          </span>
                        ) : null}
                        {it.kind === "DIAGNOSTIC" && it.diagnosticReportId ? (
                          <Link
                            href={`/dashboard/diagnostics/reports/${it.diagnosticReportId}`}
                            className="shrink-0 text-xs font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)] transition-colors"
                          >
                            Тайлан үзэх →
                          </Link>
                        ) : needsReport && !cancelled && orderStarted && canEdit ? (
                          <Link
                            href={`/dashboard/orders/${orderId}/diagnostics/new?itemId=${it.id}`}
                            className="shrink-0 text-xs font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)] transition-colors"
                          >
                            Бөглөх →
                          </Link>
                        ) : needsReport && !cancelled ? (
                          <span
                            title="Засварын хуудас эхлээгүй байна — эхлүүлсний дараа оношилгоо бөглөх боломжтой"
                            className="shrink-0 text-xs text-[var(--oc-muted3)] cursor-not-allowed"
                          >
                            Эхлүүлсний дараа бөглөнө
                          </span>
                        ) : null}
                      </div>
                      {assignment && g.kind !== "PART" ? (
                        <ItemAssignee
                          item={it}
                          config={assignment}
                          editable={
                            !cancelled &&
                            (assignment.canAssign ||
                              ((canEdit || it.assignedToId === assignment.currentUserId) &&
                                (!it.assignedToId || it.assignedToId === assignment.currentUserId)))
                          }
                        />
                      ) : null}
                      {cancelled && it.cancelledAt ? (
                        <div className="text-xs text-[var(--oc-muted3)] mt-0.5">
                          Цуцалсан: {it.cancelledByName ?? "—"} ·{" "}
                          {fmtDateTime(it.cancelledAt)}
                        </div>
                      ) : null}
                    </td>
                    <td
                      className={`hidden sm:table-cell px-2.5 py-3 border-b border-[var(--oc-line2)] ${cancelled ? "opacity-50" : ""}`}
                    >
                      <KindTag kind={g.kind} />
                    </td>
                    <td
                      className="hidden sm:table-cell px-2.5 py-3 border-b border-[var(--oc-line2)] text-right font-plex-mono text-[var(--oc-ink)] tabular-nums whitespace-nowrap"
                    >
                      {qtyText(it.quantity)}
                    </td>
                    <td className="hidden sm:table-cell px-2.5 py-3 border-b border-[var(--oc-line2)] text-right font-plex-mono text-[var(--oc-muted3)] tabular-nums whitespace-nowrap">
                      <PriceCell
                        itemId={it.id}
                        unitPrice={it.unitPrice}
                        editable={canChangePrice && !cancelled && !completedLocked && !paymentLocked}
                      />
                    </td>
                    <td
                      className={`px-2.5 py-3 border-b border-[var(--oc-line2)] text-right font-plex-mono font-semibold tabular-nums whitespace-nowrap ${showActionColumn ? "" : "pr-[22px]"} ${cancelled ? "opacity-50" : "text-[var(--oc-ink)]"}`}
                    >
                      {formatTugrik(it.total)}
                    </td>
                    {showActionColumn ? (
                      <td className="pl-2.5 pr-[22px] py-3 border-b border-[var(--oc-line2)]">
                        <div className="flex items-center justify-end gap-1">
                          {rowCanChangeStatus &&
                            g.kind !== "PART" &&
                            canChangeServiceItemStatus(status) ? (
                            <ItemStatusSelect
                              itemId={it.id}
                              status={status}
                              statuses={rowStatuses}
                              disabledReason={
                                statusLocked
                                  ? DIAGNOSTIC_REPORT_LINKED_REASON
                                  : !orderStarted
                                  ? "Засварын хуудас эхлээгүй байна — эхлүүлсний дараа явц өөрчлөх боломжтой"
                                  : needsReport && status === "PENDING"
                                    ? "Оношилгоо эхлээгүй байна — бөглөж эхлэхэд автоматаар \"Эхэлсэн\" болно"
                                    : null
                              }
                            />
                          ) : null}
                          {completedLocked && !rowCanChangeStatus ? (
                            <span
                              title={COMPLETED_LOCKED_REASON}
                              className="text-[11px] text-[var(--oc-muted3)] cursor-not-allowed"
                            >
                              Түгжигдсэн
                            </span>
                          ) : null}
                          {canEdit && !paymentLocked && isServiceItemCancellable(status) ? (
                            <ConfirmForm
                              action={cancelOrderItemAction}
                              message={`\"${it.description}\" мөрийг цуцлах уу?`}
                            >
                              <input type="hidden" name="itemId" value={it.id} />
                              <button
                                type="submit"
                                aria-label={`"${it.description}" мөрийг цуцлах`}
                                title="Цуцлах"
                                className="w-9 h-9 sm:w-8 sm:h-8 shrink-0 rounded-lg inline-flex items-center justify-center bg-transparent text-[var(--oc-muted3)] hover:text-red-400 hover:bg-red-500/10 light:hover:text-red-600 transition-colors"
                              >
                                <svg
                                  width="16"
                                  height="16"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <path d="M3 6h18" />
                                  <path d="M8 6V4h8v2" />
                                  <path d="M19 6l-1 14H6L5 6" />
                                  <path d="M10 11v6" />
                                  <path d="M14 11v6" />
                                </svg>
                              </button>
                            </ConfirmForm>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>

      {/* Нийт дүн — бүлэг тус бүрийн дэд дүнг дээрх бүлгийн гарчигт аль
          хэдийн харуулсан тул энд давхардуулахгүй. */}
      <div className="px-[22px] py-3.5 bg-[var(--oc-panel2)]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[var(--oc-ink)]">Нийт дүн</span>
          <span className="font-plex-mono text-lg font-semibold text-[var(--oc-ink)] tabular-nums">
            {formatTugrik(grandTotal)}
          </span>
        </div>
      </div>
    </div>
  );
}

// `orders.itemPrice` эрхтэй хэрэглэгчид мөрийн нэгж үнийг шууд энд засна —
// "100,000.00" форматтай (formatPriceInput), фокус алдахад утга өөрчлөгдсөн
// бол автоматаар submit хийнэ (статус <select>-тэй адил зарчим). Амжилттай
// хадгалсны дараа сервэрээс шинэ `unitPrice` ирэхэд (анхны mount-ыг тооцохгүй)
// local state-ийг дахин тохируулаад, дараагийн мөрийг шууд засаж болохоор
// input-ыг дахин focus/select хийнэ — олон мөр дараалан засахад тав тухтай.
/**
 * Мөрийн явц сонгогч — controlled select. Өмнө нь `<form action>` доторх
 * uncontrolled `defaultValue` байсан тул React 19 action дууссаны дараа формыг
 * автоматаар reset хийж, select эхний сонголт ("Хүлээгдэж буй") руу буцдаг
 * байв. Одоо action-ыг шууд дуудаж, дуустал optimistic утгыг харуулна;
 * дараа нь серверээс ирсэн `status` (амжилтгүй бол хуучин утга) руу шилжинэ.
 */
function ItemStatusSelect({
  itemId,
  status,
  statuses,
  disabledReason,
}: {
  itemId: string;
  status: ServiceItemStatus;
  statuses: readonly ServiceItemStatus[];
  /** null бол идэвхтэй; утгатай бол идэвхгүй бөгөөд tooltip-д харагдана. */
  disabledReason: string | null;
}) {
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(status);
  const [pending, startTransition] = useTransition();
  const toast = useOptionalToast();

  return (
    <div className="flex flex-col gap-0.5">
    <ItemStatusMenu
      value={optimisticStatus}
      options={statuses}
      disabled={disabledReason !== null}
      pending={pending}
      title={disabledReason ?? "Явц өөрчлөх"}
      onSelect={(next) => {
        startTransition(async () => {
          setOptimisticStatus(next);
          const fd = new FormData();
          fd.set("itemId", itemId);
          fd.set("status", next);
          const result = await changeOrderItemStatusAction(fd);
          if (result?.error) toast?.error(result.error);
        });
      }}
    />
    {/* Touch дэлгэцэд title tooltip харагддаггүй — шалтгааныг бичгээр. */}
    {disabledReason ? (
      <span className="w-[9.5rem] text-[10.5px] leading-snug text-[var(--oc-muted3)] whitespace-normal">
        {disabledReason.split(" — ")[0]}
      </span>
    ) : null}
    </div>
  );
}

/**
 * Мөрийн засварчин: нэр (сонгоогүй бол толгойн мастер, бүдэг) ба эрхтэй бол
 * жижиг select. orders.assign эрхгүй хүн зөвхөн өөрийгөө авах / өөрийгөө
 * хасах боломжтой (сервер ч ижил дүрмээр шалгана).
 */
function ItemAssignee({
  item,
  config,
  editable,
}: {
  item: OrderItemLite;
  config: ItemAssignmentConfig;
  editable: boolean;
}) {
  const [optimistic, setOptimistic] = useOptimistic(item.assignedToId ?? "");
  const [pending, startTransition] = useTransition();
  const toast = useOptionalToast();
  const fallback = config.fallbackName ? `${config.fallbackName} (хуудасны мастер)` : "Сонгоогүй";
  const options = config.canAssign
    ? config.technicians
    : config.technicians.filter((t) => t.id === config.currentUserId);
  // Одоогийн засварчин жагсаалтад байхгүй (идэвхгүй болсон г.м) бол нэрийг нь хадгална.
  const missingCurrent =
    item.assignedToId && !options.some((t) => t.id === item.assignedToId)
      ? { id: item.assignedToId, name: item.assignedToName ?? "—" }
      : null;

  if (!editable) {
    return (
      <div className="mt-1 text-xs text-[var(--oc-muted3)]">
        Засварчин:{" "}
        {item.assignedToName ? (
          <span className="font-medium text-[var(--oc-ink2)]">{item.assignedToName}</span>
        ) : (
          <span>{fallback}</span>
        )}
      </div>
    );
  }

  return (
    <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--oc-muted3)]">
      Засварчин:
      <select
        value={optimistic}
        disabled={pending}
        aria-label={`"${item.description}" мөрийн засварчин`}
        onChange={(e) => {
          const next = e.target.value;
          startTransition(async () => {
            setOptimistic(next);
            const fd = new FormData();
            fd.set("itemId", item.id);
            fd.set("assignedToId", next);
            const result = await setOrderItemAssigneeAction(fd);
            if (result?.error) toast?.error(result.error);
          });
        }}
        className="h-7 max-w-[14rem] rounded-md border border-[var(--oc-line)] bg-[var(--oc-panel2)] px-1.5 text-xs text-[var(--oc-ink2)] disabled:opacity-60"
      >
        <option value="">{fallback}</option>
        {missingCurrent ? <option value={missingCurrent.id}>{missingCurrent.name}</option> : null}
        {options.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function PriceCell({
  itemId,
  unitPrice,
  editable,
}: {
  itemId: string;
  unitPrice: string;
  editable: boolean;
}) {
  const [value, setValue] = useState(() => formatPriceInput(unitPrice));
  const toast = useOptionalToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    setValue(formatPriceInput(unitPrice));
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [unitPrice]);

  // Бичиж байх үед курсорыг үргэлж утгын төгсгөлд байлгана — таслал
  // нэмэгдэх/хасагдахад курсор дундуур үсэрч эвдрэхээс сэргийлнэ.
  useEffect(() => {
    const el = inputRef.current;
    if (el && document.activeElement === el) {
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [value]);

  if (!editable) return <>{formatTugrik(unitPrice)}</>;

  return (
    <form
      action={async (fd) => {
        const result = await changeOrderItemPriceAction(fd);
        if (result?.error) {
          toast?.error(result.error);
          setValue(formatPriceInput(unitPrice));
        }
      }}
    >
      <input type="hidden" name="itemId" value={itemId} />
      <div className="flex items-center justify-end">
        <input
          ref={inputRef}
          name="unitPrice"
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(liveFormatPriceInput(e.target.value))}
          onBlur={(e) => {
            const formatted = formatPriceInput(e.target.value);
            setValue(formatted);
            if (formatted !== formatPriceInput(unitPrice)) {
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className="compact-input !py-1 !pl-1.5 !pr-1 !text-[11px] !rounded-lg w-full min-w-0 text-right"
        />
        <span className="shrink-0 text-[11px] text-[var(--oc-muted3)] pr-1.5">₮</span>
      </div>
    </form>
  );
}

function TabButton({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${active
        ? "border-[var(--oc-ink)] bg-[var(--oc-ink)] text-[var(--oc-panel)]"
        : "border-[var(--oc-line)] text-[var(--oc-ink)] hover:bg-[var(--oc-panel2)]"
        }`}
    >
      {label}
      <span
        className={`font-plex-mono tabular-nums text-xs ${active ? "opacity-70" : "text-[var(--oc-muted3)]"}`}
      >
        {count}
      </span>
    </button>
  );
}

// Мөрийн төрлийн жижиг шошго: ажил — саарал, сэлбэг — улаавтар,
// оношилгоо — мэдээллийн (sky) өнгө, хураамж — зөвхөн хүрээтэй.
const KIND_TAG_CLASS: Record<ItemKind, string> = {
  LABOR: "bg-[var(--oc-panel2)] text-[var(--oc-ink)]",
  DIAGNOSTIC: "bg-sky-500/10 text-sky-400 light:text-sky-700",
  PART: "bg-[var(--oc-accent)]/10 text-[var(--oc-accent-text)]",
  FEE: "border border-[var(--oc-line)] text-[var(--oc-muted3)]",
};

function KindTag({ kind, className = "" }: { kind: ItemKind; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-[6px] px-2 py-[3px] text-[11px] font-medium leading-none ${KIND_TAG_CLASS[kind]} ${className}`}
    >
      {ITEM_KIND_LABEL[kind]}
    </span>
  );
}
