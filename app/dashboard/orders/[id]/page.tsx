import { formerPlate, plateLabel } from "@/lib/vehicle-plate";
import { orderCompleteBlocker } from "@/lib/orders/order-complete-guard";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Prisma } from "@/app/generated/prisma/client";
import { deleteOrderAction } from "@/app/_actions/orders";
import { ConfirmForm } from "@/app/_components/confirm-form";
import { Btn } from "@/app/_components/landing-ops-ui";
import { requireUser } from "@/lib/auth";
import { getBranchVisibility } from "@/lib/branch-visibility";
import { getEnabledModules } from "@/lib/plan-modules-server";
import {
  orderAssignableWhere,
  canCreate,
  canDelete,
  canEdit,
  canView,
  hasPermission,
  workingBranchScopeId,
} from "@/lib/auth/roles";
import { canAssignOrders, canEditOrder as canEditAssignedOrder, canViewOrder, orderEditScope } from "@/lib/auth/order-access";
import { redirect } from "next/navigation";
import { tenantVisibleTemplateWhere } from "@/lib/diagnostics";
import { customerLabel } from "@/lib/customers";
import type { ServiceKind } from "@/lib/services";
import {
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  ORDER_STATUS_TRANSITIONS,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
  INTERNAL_LABEL,
  ITEM_KIND_LABEL,
  INTERNAL_PAYMENT_NOTE,
  POSTPAID_LABEL,
  POSTPAID_SETTLEMENT_NOTE,
  type OrderStatus,
  type PaymentStatus,
  canFillDiagnostics,
  formatTugrik,
} from "@/lib/orders";
import { canSettlePostpaidOrder } from "@/lib/orders/order-commands";
import { getOrderSettings } from "@/lib/orders/order-settings-server";
import { prisma } from "@/lib/prisma";
import { calculateServiceItemDurationMinutes } from "@/lib/service-duration";
import type { QPayBankUrl } from "@/lib/qpay-tenant";
import { AddItemForm } from "./add-item-form";
import { IntakeRecord } from "./intake-record";
import { parseChecklistSnapshot } from "@/lib/orders/order-settings";
import { OrderItems } from "./order-items";
import { OrderPaymentsList } from "./order-payments-list";
import { OrderRefunds } from "./order-refunds";
import { canManageRefunds, listOrderRefunds } from "@/lib/orders/order-refund-commands";
import { openSessionBranchIds } from "../../cash/open-sessions";
import { PAYMENT_LEDGER_SELECT } from "@/lib/orders/order-payment-commands";
import { PAID_PAYMENT_LOCKED_CANCEL_REASON } from "@/lib/cash/locked-copy";
import { findLockedPaymentIds } from "@/lib/cash/session-attach";
import { bankRef } from "@/lib/payment-accounts";
import { listPickerAccounts } from "@/lib/payment-account-service";
import { isBranchQPayDisabled } from "@/lib/branch-payment-methods";
import { StatusControls } from "./status-controls";
import { OrderTabs } from "./order-tabs";
import { formatDuration } from "@/lib/category-duration";
import { OrderForm } from "../order-form";
import { FlagChip, StatusChip } from "@/app/_components/status-chip";
import { vehicleOwnerIsOrganization } from "@/lib/vehicles/owner-kind";
import { PAYMENT_MODES } from "@/lib/orders/payment-mode";

export const metadata = {
  title: "Засварын хуудасны дэлгэрэнгүй",
};

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const diagnosticsInPlan = (await getEnabledModules(user.tenant.plan)).has("enable_diagnostics");
  if (!canView(user, "orders")) redirect("/dashboard");
  const canChangeItemStatus = hasPermission(user, "orders.itemStatus");
  const canChangeItemPrice = hasPermission(user, "orders.itemPrice");
  const canViewItemHistory = hasPermission(user, "orders.itemHistory");
  const canDeleteOrder = canDelete(user, "orders");
  const canEditPayments = canEdit(user, "payments");
  const canRecordPayments = canCreate(user, "payments");
  const canReversePayments = canDelete(user, "payments");
  const scopeBranchId = workingBranchScopeId(user);
  // Энгийн багц (ганц салбар): салбарыг нууна.
  const { hideBranches } = await getBranchVisibility(user);
  const { id } = await params;
  // Бүх (салбарын) засварыг засах эрхтэй — менежер/эзэн. Зөвхөн өөрт оноогдсоныг
  // засагч (засварчин) товч харагдацтай: бүтэн маягтгүй, хуудсыг цуцлахгүй,
  // «Статус» карт утсан дээр дээр гарна.
  const fullOrderEditor = orderEditScope(user) === "branch";

  const [order, branches, customers, vehicles, technicians, services, diagnosticTemplates] = await Promise.all([
    prisma.serviceOrder.findFirst({
      where: {
        id,
        tenantId: user.tenantId,
        ...(scopeBranchId ? { branchId: scopeBranchId } : {}),
      },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            cancelledBy: { select: { firstName: true, lastName: true } },
            assignedTo: { select: { firstName: true, lastName: true } },
            diagnosticTemplate: { select: { type: true, durationMin: true } },
            service: {
              select: {
                durationValue: true,
                durationUnit: { select: { name: true, code: true } },
              },
            },
          },
        },
        categories: {
          orderBy: { createdAt: "asc" },
        },
        intakePhotos: {
          orderBy: { createdAt: "asc" },
          select: { id: true, path: true },
        },
        intakeRecordedBy: { select: { firstName: true, lastName: true } },
        customer: { select: { id: true, fullName: true, phone: true } },
        vehicle: {
          select: {
            id: true,
            plate: true,
            vin: true,
            make: true,
            model: true,
            year: true,
          },
        },
        branch: { select: { name: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
    prisma.branch.findMany({
      where: {
        tenantId: user.tenantId,
        ...(scopeBranchId ? { id: scopeBranchId } : {}),
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
    // Бүтэн маягтын сонголтууд — засварчинд хэрэггүй (утсанд хүнд).
    !fullOrderEditor ? Promise.resolve([]) : prisma.customer.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, phone: true, isOrganization: true, orgName: true, orgRegnum: true },
    }),
    !fullOrderEditor ? Promise.resolve([]) : prisma.tenantVehicle
      .findMany({
        where: { tenantId: user.tenantId, isActive: true },
        orderBy: { createdAt: "desc" },
        select: {
          customerId: true,
          isPostpaid: true,
          customer: { select: { isOrganization: true } },
          vehicle: {
            select: { id: true, plate: true, vin: true, make: true, model: true, ownerRegnum: true },
          },
        },
      })
      .then((rows) =>
        rows.map(({ vehicle: { ownerRegnum, ...vehicle }, customer, ...r }) => ({
          ...vehicle,
          customerId: r.customerId,
          isPostpaid: r.isPostpaid,
          ownerIsOrganization: vehicleOwnerIsOrganization(customer, ownerRegnum),
        })),
      ),
    prisma.user.findMany({
      where: {
        tenantId: user.tenantId,
        isActive: true,
        ...orderAssignableWhere(user.tenantId),
      },
      orderBy: { firstName: "asc" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        branchId: true,
        assignableBranchIds: true,
        isOwner: true,
        role: { select: { name: true } },
      },
    }),
    prisma.service.findMany({
      where: {
        tenantId: user.tenantId,
        isActive: true,
        // Үлдэгдэлгүй сэлбэгийг ч жагсаана ("Үлдэгдэлгүй" гэж тэмдэглэнэ) — эс
        // бөгөөс шинэ сэлбэг огт харагдахгүй, «Сэлбэг» tab идэвхгүй болдог.
        // Үлдэгдэл хүрэхгүй бол addOrderItemCommand тодорхой алдаа буцаана.
        type: { in: ["LABOR", "GOODS"] },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
      select: {
        id: true,
        type: true,
        name: true,
        code: true,
        price: true,
        stock: true,
        unit: { select: { name: true } },
        categoryId: true,
        category: { select: { name: true } },
      },
    }),
    prisma.diagnosticTemplate.findMany({
      where: { ...tenantVisibleTemplateWhere(user.tenantId), isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        type: true,
        price: true,
        durationMin: true,
      },
    }),
  ]);

  // QPay тохиргоо + одоо хүлээгдэж байгаа QPay invoice + бүртгэгдсэн
  // төлбөрүүдийн жагсаалт (арга бүрээр — жишээ нь 20,000₮ QPay, 50,000₮ бэлнээр).
  const [qpayConfig, pendingOrderPayment, orderPayments, pickerAccounts, branchQpayDisabled] = await Promise.all([
    prisma.tenantQPaySettings.findUnique({
      where: { tenantId: user.tenantId },
      select: { enabled: true },
    }),
    prisma.orderPayment.findFirst({
      where: { orderId: id, status: "PENDING", method: "QPAY" },
      orderBy: { createdAt: "desc" },
    }),
    prisma.orderPayment.findMany({
      where: { orderId: id, status: { not: "PENDING" } },
      orderBy: { createdAt: "desc" },
      select: PAYMENT_LEDGER_SELECT,
    }),
    // Төлбөрийн арга салбараар: зөвхөн захиалгын салбарт идэвхтэй аргууд.
    listPickerAccounts(user.tenantId, order?.branchId),
    order ? isBranchQPayDisabled(prisma, user.tenantId, order.branchId) : false,
  ]);
  const qpayReady = Boolean(qpayConfig?.enabled);
  const lockedPaymentIds = await findLockedPaymentIds(prisma, user.tenantId, orderPayments.map((p) => p.id));
  // Төлбөрийн буцаалт («Төлбөр» таб). Эрхгүй/хүрээнээс гадуур бол хоосон.
  const refundInfo = order
    ? await listOrderRefunds({ actor: user, orderId: order.id }).catch(() => ({ refunds: [], refundable: "0" }))
    : { refunds: [], refundable: "0" };

  if (!order) notFound();
  if (!canViewOrder(user, order)) redirect("/dashboard/orders");
  const canEditOrder = canEditAssignedOrder(user, order);
  const orderSettings = await getOrderSettings(prisma, user.tenantId);
  // Засварчин оноох горим: "none" үед мастерыг огт харуулахгүй, "item" үед мөр бүрт.
  const assignmentMode = orderSettings.assignmentMode;
  const assignmentOff = assignmentMode === "none";
  // "item" горим: энэ салбарт оноож болох засварчид (мөрийн сонгогчид).
  const itemTechnicians =
    assignmentMode === "item"
      ? technicians
          .filter(
            (t) =>
              !t.branchId ||
              t.branchId === order.branchId ||
              t.assignableBranchIds.includes(order.branchId),
          )
          .map((t) => ({ id: t.id, name: `${t.lastName} ${t.firstName}` }))
      : [];

  const status = order.status as OrderStatus;
  const paymentStatus = order.paymentStatus as PaymentStatus;
  const allowedTransitions = fullOrderEditor
    ? ORDER_STATUS_TRANSITIONS[status]
    : ORDER_STATUS_TRANSITIONS[status].filter((t) => t !== "CANCELLED");
  const remainingAmount = (order.totalAmount ?? new Prisma.Decimal(0))
    .minus(order.paidAmount ?? new Prisma.Decimal(0))
    .toString();
  const isEditable = status !== "COMPLETED" && status !== "CANCELLED";
  const diagnosticsFillable = canFillDiagnostics(status);
  const serviceItemDurationMinutes = calculateServiceItemDurationMinutes(order.items);

  // Гүйцэтгэлийн прогресс: цуцлагдаагүй мөрүүдээс хэд нь дууссан вэ.
  // Сэлбэг (PART) мөрүүд явцгүй тул тооцоололд оролцохгүй.
  // Зөвхөн хуудас эхэлсэн (IN_PROGRESS) үед харуулна.
  const orderStarted = diagnosticsFillable;
  const activeItems = order.items.filter(
    (it) => it.status !== "CANCELLED" && it.kind !== "PART",
  );
  const completedItemsCount = activeItems.filter(
    (it) => it.status === "COMPLETED",
  ).length;
  const progressPercent =
    activeItems.length > 0
      ? Math.round((completedItemsCount / activeItems.length) * 100)
      : 0;

  // Оношилгоо (kind=DIAGNOSTIC) мөрүүд: тайлан бөглөгдсөн эсэхийг "Гүйцэтгэл"
  // тоймд ашиглана — бөглөх/үзэх нь тухайн мөрөөс өөрөөс нь (OrderItems).
  const diagnosticItems = activeItems.filter((it) => it.kind === "DIAGNOSTIC");
  const unfilledDiagnosticItems = diagnosticItems.filter(
    (it) => !it.diagnosticReportId,
  );
  const filledDiagnosticCount = diagnosticItems.length - unfilledDiagnosticItems.length;

  // Төлөгдсөн төлбөртэй бол мөрийн мөнгөн дүнг өөрчлөхгүй (сервер ч хориглоно).
  const hasPaidPayment = orderPayments.some((p) => p.status === "PAID");
  // Дууссан дараа тооцоот захиалгын төлбөрийг зөвхөн orders.closeUnpaidPostpaid эрхтэй хүн бүртгэнэ.
  const canSettle = canSettlePostpaidOrder(user, { isPostpaid: order.isPostpaid, status: order.status });
  // Every user-initiated money write (record / QPay start / reverse) needs the order's branch register open.
  const cashSessionOpen =
    (canRecordPayments || canReversePayments || canEditPayments) && canSettle
      ? (await openSessionBranchIds(user.tenantId, [order.branchId])).length > 0
      : true;
  const settlementLocked = !canSettle;
  // «Дуусгах»-ын урьдчилсан нөхцөл — applyOrderPatchCommand-ийн шалгалттай ижил.
  const unfinishedItemsCount = activeItems.length - completedItemsCount;
  const remainingDecimal = (order.totalAmount ?? new Prisma.Decimal(0)).minus(
    order.paidAmount ?? new Prisma.Decimal(0),
  );
  const completeGuardInput = {
    unfilledDiagnostics: unfilledDiagnosticItems.length,
    unfinishedItems: unfinishedItemsCount,
    isInternal: order.isInternal,
    isPostpaid: order.isPostpaid,
    remaining: remainingDecimal,
    canCloseUnpaidPostpaid: hasPermission(user, "orders.closeUnpaidPostpaid"),
    settings: orderSettings,
  };
  const completeBlocker = orderCompleteBlocker(completeGuardInput);
  const completeBlockedReason = completeBlocker?.message ?? null;
  // Ижил оношилгоо нэг засварын хуудсанд давхардаж болохгүй тул аль хэдийн
  // нэмэгдсэн загваруудыг "+ Мөр нэмэх" сонголтоос хасна.
  const usedDiagnosticTemplateIds = new Set(
    diagnosticItems
      .map((it) => it.diagnosticTemplateId)
      .filter((id): id is string => Boolean(id)),
  );

  const fmtDate = (d: Date, withTime = true) =>
    d.toLocaleString("mn-MN", {
      timeZone: "Asia/Ulaanbaatar",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      hour12: false,
    });
  const assigneeName = order.assignedTo
    ? `${order.assignedTo.lastName} ${order.assignedTo.firstName}`
    : null;
  const assigneeInitials = order.assignedTo
    ? `${order.assignedTo.firstName.charAt(0)}${order.assignedTo.lastName.charAt(0)}`.toUpperCase()
    : "";
  const elapsedMinutes = order.startedAt
    ? Math.max(0, Math.round(((order.completedAt ?? new Date()).getTime() - order.startedAt.getTime()) / 60000))
    : null;
  const oldPlate = formerPlate(order.plateSnapshot, order.vehicle.plate);
  const canOpenEditForm = isEditable && canEditOrder && fullOrderEditor;
  const paymentMode = order.isInternal ? "internal" : order.isPostpaid ? "postpaid" : "regular";
  const paymentModeInfo = PAYMENT_MODES.find((m) => m.value === paymentMode);

  // Явцын шат — бодит төлөв/огноогоор (QC шат системд байхгүй).
  type Step = { key: string; label: string; done: boolean; sub?: string | null };
  const steps: Step[] = [
    { key: "intake", label: "Хүлээн авсан", done: true, sub: fmtDate(order.intakeRecordedAt ?? order.createdAt, false) },
    {
      key: "work",
      label: "Засвар",
      done: status === "COMPLETED",
      sub: order.startedAt ? `${fmtDate(order.startedAt, false)}-нөөс` : null,
    },
    ...(order.isInternal
      ? []
      : [
          {
            key: "pay",
            label: order.isPostpaid ? "Тооцоо (дараа)" : "Төлбөр",
            done: paymentStatus === "PAID",
            sub: order.paidAt ? fmtDate(order.paidAt, false) : null,
          },
        ]),
    {
      key: "done",
      label: "Дууссан",
      done: status === "COMPLETED",
      sub: order.completedAt ? fmtDate(order.completedAt, false) : null,
    },
  ];
  // «Төлбөр» таб: цуцлагдаагүй мөрүүдийн төрөл тус бүрийн дэд дүн.
  const kindTotals = (Object.keys(ITEM_KIND_LABEL) as (keyof typeof ITEM_KIND_LABEL)[])
    .map((kind) => ({
      kind,
      sum: order.items
        .filter((it) => it.kind === kind && it.status !== "CANCELLED")
        .reduce((acc, it) => acc.plus(it.total), new Prisma.Decimal(0)),
    }))
    .filter((k) => !k.sum.isZero());
  const currentStepKey = status === "SCHEDULED" ? "work" : (steps.find((s) => !s.done)?.key ?? null);

  return (
    <div className="flex-1 w-full min-h-0">
      <div className="flex w-full flex-col gap-[18px] p-4 sm:px-8 sm:py-6">
        {/* Толгой: гарчиг + машин/үйлчлүүлэгч/мастер, баруун талд үйлдлүүд */}
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
            <nav aria-label="Замчлал" className="text-[13px] text-[var(--oc-muted3)]">
              <Link href="/dashboard/orders" className="transition-colors hover:text-[var(--oc-accent-text)]">
                Засварын хуудас
              </Link>{" "}
              / <span className="font-plex-mono">#{order.number}</span>
            </nav>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[26px] font-bold tracking-tight text-[var(--oc-ink)] sm:text-[28px]">
                Засварын хуудас <span className="font-plex-mono font-medium">#{order.number}</span>
              </h1>
              <div data-tour="order-badges" className="flex flex-wrap items-center gap-1.5">
                <StatusChip tone={ORDER_STATUS_TONE[status]} pulse={status === "IN_PROGRESS"}>
                  {ORDER_STATUS_LABEL[status]}
                </StatusChip>
                {order.isInternal ? <FlagChip icon={<BuildingIcon />}>{INTERNAL_LABEL}</FlagChip> : null}
                {order.isPostpaid ? <FlagChip icon={<ContractIcon />}>{POSTPAID_LABEL}</FlagChip> : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-sm text-[var(--oc-muted3)]">
              <span>
                <b className="font-semibold text-[var(--oc-ink)]">
                  {order.vehicle.make} {order.vehicle.model}
                </b>
                {order.vehicle.year ? ` · ${order.vehicle.year}` : ""}
              </span>
              <span className="rounded-md border border-dashed border-[var(--oc-muted4)] bg-[var(--oc-panel)] px-2 py-0.5 font-plex-mono text-xs text-[var(--oc-ink)]">
                {plateLabel(order.vehicle.plate, order.vehicle.vin)}
              </span>
              {oldPlate ? <span className="text-xs">(хуучин: {oldPlate})</span> : null}
              <span>
                Үйлчлүүлэгч <b className="font-medium text-[var(--oc-ink)]">{customerLabel(order.customer)}</b>
              </span>
              {assigneeName && !assignmentOff ? (
                <span>
                  Мастер <b className="font-medium text-[var(--oc-ink)]">{assigneeName}</b>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status === "IN_PROGRESS" && elapsedMinutes != null ? (
              <span
                title="Засвар эхэлснээс хойш"
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--oc-ink)] px-3 text-sm text-[var(--oc-panel)]"
              >
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <circle cx="12" cy="13" r="8" />
                  <path d="M12 9v4l2 2M9 2h6" />
                </svg>
                <span className="font-plex-mono">{formatDuration(elapsedMinutes)}</span>
              </span>
            ) : null}
            <Link href={`/dashboard/orders/${order.id}/print`} className={HEAD_BTN}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M6 14h12v7H6z" />
              </svg>
              Хэвлэх
            </Link>
            {canDeleteOrder ? (
              <details className="relative">
                <summary
                  aria-label="Бусад үйлдэл"
                  title="Бусад үйлдэл"
                  className={`${HEAD_BTN} w-10 cursor-pointer list-none justify-center px-0 [&::-webkit-details-marker]:hidden`}
                >
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="5" cy="12" r="1.6" />
                    <circle cx="12" cy="12" r="1.6" />
                    <circle cx="19" cy="12" r="1.6" />
                  </svg>
                </summary>
                <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)] p-4 shadow-xl">
                  <ConfirmForm
                    action={deleteOrderAction}
                    message={`Засварын хуудас #${order.number}-ыг устгах уу? Энэ үйлдлийг буцаах боломжгүй.`}
                  >
                    <p className="mb-3 text-xs text-[var(--oc-muted3)]">
                      Засварын хуудсыг устгасны дараа сэргээх боломжгүй.
                    </p>
                    <input type="hidden" name="id" value={order.id} />
                    <Btn type="submit" variant="danger" className="w-full">
                      Засварын хуудсыг устгах
                    </Btn>
                  </ConfirmForm>
                </div>
              </details>
            ) : null}
          </div>
        </div>

        {/* Явцын шат */}
        {status === "CANCELLED" ? (
          <div className="rounded-[14px] border border-red-500/30 bg-red-500/[0.08] px-[18px] py-3.5 text-sm font-medium text-red-400 light:text-red-700">
            Энэ засварын хуудас цуцлагдсан.
          </div>
        ) : (
          <ol
            aria-label="Засварын явц"
            className="flex items-center gap-2.5 overflow-x-auto rounded-[14px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-[18px] py-3.5"
          >
            {steps.map((s, i) => {
              const current = s.key === currentStepKey;
              return (
                <li key={s.key} className="contents">
                  <span
                    aria-current={current ? "step" : undefined}
                    className={`flex shrink-0 items-center gap-2 whitespace-nowrap text-[13px] ${
                      current
                        ? "font-semibold text-[var(--oc-ink)]"
                        : s.done
                          ? "text-[var(--oc-ink)]"
                          : "text-[var(--oc-muted3)]"
                    }`}
                  >
                    {s.done ? (
                      <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-[var(--oc-ink)] text-[var(--oc-panel)]">
                        <svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                          <path d="M5 12l5 5 9-10" />
                        </svg>
                      </span>
                    ) : current ? (
                      <span className="box-border h-[22px] w-[22px] rounded-full border-[6px] border-[var(--oc-accent)] bg-[var(--oc-panel)]" />
                    ) : (
                      <span className="box-border h-[22px] w-[22px] rounded-full border-2 border-[var(--oc-muted4)]" />
                    )}
                    {s.label}
                    {s.sub && (current || s.done) ? (
                      <span className="font-plex-mono text-xs font-normal text-[var(--oc-muted3)]">{s.sub}</span>
                    ) : null}
                  </span>
                  {i < steps.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className={`h-0.5 min-w-4 flex-1 ${s.done ? "bg-[var(--oc-ink)]" : "bg-[var(--oc-line)]"}`}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex flex-wrap items-start gap-[18px]">
          <main className="flex min-w-0 flex-[999_1_600px] flex-col gap-4">
            <OrderTabs
              tabs={[
                {
                  id: "items",
                  label: "Ажил, сэлбэг",
                  badge: order.items.length,
                  content: (
            <section id="order-items" className={`${CARD} relative z-10 scroll-mt-20`}>
              <div data-tour="order-items" className="flex flex-wrap items-center gap-2.5 px-[22px] pt-5 pb-3.5">
                <h2 className="flex-1 text-base font-semibold text-[var(--oc-ink)]">Ажил, сэлбэг</h2>
                <span className="text-xs text-[var(--oc-muted3)]">
                  {order.items.length} мөр
                  {diagnosticItems.length > 0 ? ` · ${filledDiagnosticCount}/${diagnosticItems.length} оношилгоо` : ""} · нийт{" "}
                  <b className="font-plex-mono font-medium text-[var(--oc-ink)]">
                    {formatTugrik(order.totalAmount?.toString() ?? "0")}
                  </b>
                </span>
                {diagnosticTemplates.length === 0 && canEditOrder && diagnosticsInPlan ? (
                  <Link
                    href="/dashboard/services/diagnostics/new"
                    className="shrink-0 text-xs text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]"
                  >
                    Оношилгооны загвар үүсгэх →
                  </Link>
                ) : null}
              </div>

              {isEditable && canEditOrder ? (
                <div data-tour="order-add-item" className="px-[22px] pb-4">
                  <AddItemForm
                    orderId={order.id}
                    services={services.map((s) => ({
                      id: s.id,
                      type: s.type as ServiceKind,
                      name: s.name,
                      code: s.code,
                      unit: s.unit?.name ?? "",
                      price: s.price.toString(),
                      stock: s.stock != null ? s.stock.toString() : null,
                      laborCategoryId: s.categoryId,
                      laborCategoryName: s.category?.name ?? null,
                    }))}
                    diagnosticTemplates={diagnosticTemplates
                      .filter((t) => !usedDiagnosticTemplateIds.has(t.id))
                      .map((t) => ({
                        id: t.id,
                        name: t.name,
                        price: t.price?.toString() ?? "0",
                        durationMin: t.durationMin,
                      }))}
                    canChangePrice={canChangeItemPrice}
                    technicians={
                      assignmentMode === "item"
                        ? (canAssignOrders(user)
                            ? itemTechnicians
                            : itemTechnicians.filter((t) => t.id === user.id))
                        : undefined
                    }
                  />
                </div>
              ) : null}

              {orderStarted && activeItems.length > 0 ? (
                <div className="border-t border-[var(--oc-line2)] px-[22px] py-3">
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--oc-muted3)]">
                      Гүйцэтгэл · {completedItemsCount}/{activeItems.length} дууссан
                    </span>
                    <span
                      className={`font-plex-mono text-xs font-semibold tabular-nums ${
                        progressPercent >= 100 ? "text-[var(--oc-ok)]" : "text-[var(--oc-accent-text)]"
                      }`}
                    >
                      {progressPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--oc-line2)]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        progressPercent >= 100 ? "bg-[var(--oc-ok)]" : "bg-[var(--oc-accent)]"
                      }`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {order.items.length === 0 ? (
                <div className="border-t border-[var(--oc-line2)] px-5 py-10 text-center text-sm text-[var(--oc-muted3)]">
                  {isEditable && canEditOrder
                    ? "Ажил, сэлбэг нэмэгдээгүй байна. Дээрээс хайж нэмнэ үү."
                    : "Ажил, сэлбэг нэмэгдээгүй байна."}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-b-2xl border-t border-[var(--oc-line2)]">
                  <OrderItems
                    items={order.items.map((it) => ({
                      id: it.id,
                      kind: it.kind,
                      description: it.description,
                      quantity: it.quantity.toString(),
                      unitPrice: it.unitPrice.toString(),
                      total: it.total.toString(),
                      status: it.status,
                      cancelledAt: it.cancelledAt?.toISOString() ?? null,
                      cancelledByName: it.cancelledBy
                        ? `${it.cancelledBy.lastName} ${it.cancelledBy.firstName}`
                        : null,
                      diagnosticReportId: it.diagnosticReportId,
                      assignedToId: it.assignedToId,
                      assignedToName: it.assignedTo
                        ? `${it.assignedTo.lastName} ${it.assignedTo.firstName}`
                        : null,
                    }))}
                    assignment={
                      assignmentMode === "item"
                        ? {
                            technicians: itemTechnicians,
                            canAssign: isEditable && canAssignOrders(user),
                            currentUserId: user.id,
                            fallbackName: assigneeName,
                            canChangeOwnStatus: isEditable && canChangeItemStatus && orderEditScope(user) === "own",
                          }
                        : null
                    }
                    orderId={order.id}
                    canEdit={isEditable && canEditOrder}
                    canChangeStatus={isEditable && canChangeItemStatus}
                    canChangePrice={isEditable && canChangeItemPrice}
                    canViewHistory={canViewItemHistory}
                    orderStarted={orderStarted}
                    paymentLocked={hasPaidPayment}
                  />
                </div>
              )}
            </section>
                  ),
                },
                ...(order.isInternal
                  ? []
                  : [
                      {
                        id: "payment",
                        label: "Төлбөр",
                        badge: new Prisma.Decimal(remainingAmount).gt(0) ? formatTugrik(remainingAmount) : undefined,
                        content: (
                  <section className={`${CARD} flex flex-col gap-3.5 px-[22px] py-5`}>
                    <div className="flex items-center gap-2.5">
                <h2 className="flex-1 text-base font-semibold text-[var(--oc-ink)]">Төлбөр</h2>
                {order.isInternal ? null : (
                  <StatusChip tone={PAYMENT_STATUS_TONE[paymentStatus]}>{PAYMENT_STATUS_LABEL[paymentStatus]}</StatusChip>
                )}
              </div>
                    <dl className="flex flex-col gap-2 text-sm">
                      {kindTotals.map((k) => (
                        <div key={k.kind} className="flex justify-between">
                          <dt className="text-[var(--oc-muted3)]">{ITEM_KIND_LABEL[k.kind]}</dt>
                          <dd className="font-plex-mono text-[var(--oc-ink)]">{formatTugrik(k.sum.toString())}</dd>
                        </div>
                      ))}
                    </dl>
                    <dl className="flex flex-col gap-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[var(--oc-muted3)]">Нийт дүн</dt>
                  <dd className="font-plex-mono text-[var(--oc-ink)]">{formatTugrik(order.totalAmount?.toString() ?? "0")}</dd>
                </div>
                {order.isInternal ? null : (
                  <>
                    <div className="flex justify-between">
                      <dt className="text-[var(--oc-muted3)]">Төлсөн</dt>
                      <dd className="font-plex-mono text-[var(--oc-ink)]">{formatTugrik(order.paidAmount?.toString() ?? "0")}</dd>
                    </div>
                    {order.paidAt ? (
                      <div className="flex justify-between">
                        <dt className="text-[var(--oc-muted3)]">Төлсөн огноо</dt>
                        <dd className="font-plex-mono text-xs text-[var(--oc-ink)]">{fmtDate(order.paidAt)}</dd>
                      </div>
                    ) : null}
                    <div className="flex items-baseline justify-between border-t border-[var(--oc-line2)] pt-2.5">
                      <dt className="font-semibold text-[var(--oc-ink)]">Үлдэгдэл</dt>
                      {new Prisma.Decimal(remainingAmount).gt(0) ? (
                        <dd className="font-plex-mono text-[22px] font-medium text-[var(--oc-ink)]">{formatTugrik(remainingAmount)}</dd>
                      ) : (
                        <dd className="font-plex-mono text-[22px] font-medium text-[var(--oc-ok)]">✓ {formatTugrik("0")}</dd>
                      )}
                    </div>
                  </>
                )}
              </dl>
                    <div className="flex items-center gap-2 rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2.5 text-[13px] text-[var(--oc-ink2)]">
                <span className="flex-1">
                  Нөхцөл: <b className="font-semibold text-[var(--oc-ink)]">{paymentModeInfo?.label}</b>
                  {order.isInternal ? ` — ${INTERNAL_PAYMENT_NOTE}` : paymentModeInfo ? ` — ${paymentModeInfo.hint}` : ""}
                </span>
                {canOpenEditForm ? (
                  <a href="#order-edit-form" className="shrink-0 font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]">
                    Солих
                  </a>
                ) : null}
              </div>
                    <div className="border-t border-[var(--oc-line2)] pt-3.5">
                      <div className="mb-2 font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">
                        Төлбөрүүд
                      </div>
                      <OrderPaymentsList
                    show="rows"
                    orderId={order.id}
                    payments={orderPayments.map((p) => ({
                      id: p.id,
                      amount: p.amount.toString(),
                      method: p.method,
                      status: p.status,
                      createdAt: p.createdAt.toISOString(),
                      bankId: p.bankId,
                      bankLabel: bankRef(p.bankAccount).bankLabel,
                      settlementId: p.settlementId,
                      locked: lockedPaymentIds.has(p.id),
                    }))}
                    banks={pickerAccounts}
                    canManageAccounts={hasPermission(user, "cash.manage")}
                    cashSessionOpen={cashSessionOpen}
                    remaining={remainingAmount}
                    canRecord={canRecordPayments && canSettle}
                    canReverse={canReversePayments && canSettle}
                    qpayAvailable={canEditPayments && canSettle && paymentStatus !== "PAID" && !branchQpayDisabled}
                    qpayConfigured={qpayReady}
                    pendingQPay={
                      pendingOrderPayment
                        ? {
                            id: pendingOrderPayment.id,
                            qrImage: pendingOrderPayment.qrImage,
                            urls: Array.isArray(pendingOrderPayment.qpayUrls)
                              ? (pendingOrderPayment.qpayUrls as unknown as QPayBankUrl[])
                              : [],
                            amount: pendingOrderPayment.amount.toString(),
                          }
                        : null
                    }
                  />
                      <OrderRefunds
                        orderId={order.id}
                        refunds={refundInfo.refunds}
                        refundable={refundInfo.refundable}
                        canRefund={canManageRefunds(user) && !order.isInternal}
                        cashSessionOpen={cashSessionOpen}
                        banks={pickerAccounts}
                      />
                    </div>
                  </section>
                        ),
                      },
                    ]),
                {
                  id: "intake",
                  label: "Хүлээн авалт",
                  content: (
                  <section className={`${CARD} flex flex-col gap-3.5 px-[22px] py-5`}>
                    <div className="flex items-center gap-2.5">
                      <h2 className="flex-1 text-base font-semibold text-[var(--oc-ink)]">Хүлээн авалт</h2>
                      {order.intakeRecordedAt ? (
                        <span className="font-plex-mono text-xs text-[var(--oc-muted3)]">{fmtDate(order.intakeRecordedAt)}</span>
                      ) : null}
                    </div>
                  <IntakeRecord
                    notes={order.intakeNotes}
                    photos={order.intakePhotos}
                    signaturePath={order.intakeSignaturePath}
                    mileageKm={order.intakeMileageKm}
                    checklist={parseChecklistSnapshot(order.intakeChecklist)}
                    recordedAtLabel={
                      order.intakeRecordedAt
                        ? order.intakeRecordedAt.toLocaleString("mn-MN", { timeZone: "Asia/Ulaanbaatar", hour12: false })
                        : null
                    }
                    recordedBy={
                      order.intakeRecordedBy
                        ? [order.intakeRecordedBy.lastName, order.intakeRecordedBy.firstName].filter(Boolean).join(" ")
                        : null
                    }
                  />
                  </section>
                  ),
                },
                {
                  id: "activity",
                  label: "Үйл явдал",
                  content: (
            <section className={`${CARD} flex flex-col gap-3.5 px-[22px] py-5`}>
              <h2 className="text-base font-semibold text-[var(--oc-ink)]">Үйл явдал, тэмдэглэл</h2>
              <ol className="flex flex-col pt-1">
                {order.completedAt ? <TimelineEvent tone="ok" title="Дууссан" time={fmtDate(order.completedAt)} /> : null}
                {order.paidAt && !order.isInternal ? (
                  <TimelineEvent tone="ink" title="Төлбөр төлөгдсөн" time={fmtDate(order.paidAt)} />
                ) : null}
                {order.startedAt ? (
                  <TimelineEvent tone="accent" title="Засвар эхэлсэн" meta={assigneeName} time={fmtDate(order.startedAt)} />
                ) : null}
                {order.notes ? (
                  <TimelineEvent tone="muted" title="Тэмдэглэл">
                    <p className="whitespace-pre-wrap rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2 text-sm leading-relaxed text-[var(--oc-ink2)]">
                      {order.notes}
                    </p>
                  </TimelineEvent>
                ) : null}
                <TimelineEvent
                  tone="ink"
                  title="Хүлээн авсан"
                  time={order.intakeRecordedAt ? fmtDate(order.intakeRecordedAt) : null}
                >
                  <span className="text-sm text-[var(--oc-ink2)]">
                    {order.intakeRecordedAt ? "Хүлээн авах бүртгэл хийсэн." : "Хүлээн авах бүртгэл хийгээгүй."}{" "}
                    <a href="#tab-intake" className="font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]">
                      Харах →
                    </a>
                  </span>
                </TimelineEvent>
                <TimelineEvent
                  tone="muted"
                  title="Хуудас үүссэн"
                  meta={order.scheduledAt ? `${fmtDate(order.scheduledAt)}-д товлосон` : null}
                  time={fmtDate(order.createdAt)}
                />
              </ol>
            </section>
                  ),
                },
                {
                  id: "details",
                  label: "Дэлгэрэнгүй",
                  content: (
                    <>
            <section data-tour="order-details" className={`${CARD} flex flex-col px-[22px] py-5`}>
              <div className="flex items-center gap-2.5 pb-1.5">
                <h2 className="flex-1 text-base font-semibold text-[var(--oc-ink)]">Дэлгэрэнгүй</h2>
                {canOpenEditForm ? (
                  <a
                    href="#order-edit-form"
                    className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[var(--oc-line)] px-2.5 text-[13px] text-[var(--oc-ink)] transition-colors hover:border-[var(--oc-muted4)]"
                  >
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M4 20h4L19 9l-4-4L4 16z" />
                    </svg>
                    Засах
                  </a>
                ) : null}
              </div>
              <dl className="text-sm">
                <KV label="Үйлчлүүлэгч">
                  <Link
                    href={`/dashboard/customers/${order.customer.id}`}
                    className="font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]"
                  >
                    {customerLabel(order.customer)}
                  </Link>
                  {order.customer.phone ? <span className="text-xs text-[var(--oc-muted3)]">{order.customer.phone}</span> : null}
                </KV>
                <KV label="Машин">
                  <Link
                    href={`/dashboard/vehicles/${order.vehicle.id}`}
                    className="font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]"
                  >
                    {order.vehicle.make} {order.vehicle.model}
                    {order.vehicle.year ? ` · ${order.vehicle.year}` : ""}
                  </Link>
                  <span className="font-plex-mono text-xs text-[var(--oc-muted3)]">
                    {order.vehicle.plate ?? ""}
                    {order.vehicle.vin ? `${order.vehicle.plate ? " · " : ""}VIN ${order.vehicle.vin}` : ""}
                  </span>
                </KV>
                {assignmentOff ? null : (
                <KV label={assignmentMode === "item" ? "Хариуцах мастер" : "Мастер"}>
                  {assigneeName ? (
                    <span className="flex items-center gap-2">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--oc-ink)] text-[10px] font-semibold text-[var(--oc-panel)]">
                        {assigneeInitials}
                      </span>
                      {assigneeName}
                    </span>
                  ) : (
                    "—"
                  )}
                </KV>
                )}
                {hideBranches ? null : <KV label="Салбар">{order.branch.name}</KV>}
                {order.categories.length > 0 ? (
                  <KV label="Ангилал">
                    <span className="flex flex-wrap gap-1.5">
                      {order.categories.map((category) => (
                        <span
                          key={category.id}
                          className="rounded-full border border-[var(--oc-line)] bg-[var(--oc-panel2)] px-2 py-0.5 text-xs text-[var(--oc-ink2)]"
                        >
                          {category.name}
                        </span>
                      ))}
                    </span>
                  </KV>
                ) : null}
                <KV label="Товлосон">
                  <span className="font-plex-mono text-[13px]">{order.scheduledAt ? fmtDate(order.scheduledAt) : "—"}</span>
                </KV>
                {order.startedAt ? (
                  <KV label="Эхэлсэн">
                    <span className="font-plex-mono text-[13px]">{fmtDate(order.startedAt)}</span>
                  </KV>
                ) : null}
                {order.completedAt ? (
                  <KV label="Дууссан">
                    <span className="font-plex-mono text-[13px]">{fmtDate(order.completedAt)}</span>
                  </KV>
                ) : null}
                {elapsedMinutes != null ? (
                  <KV label={order.completedAt ? "Нийт хугацаа" : "Үргэлжилж байна"}>{formatDuration(elapsedMinutes)}</KV>
                ) : null}
              </dl>
            </section>
            {canOpenEditForm ? (
              <details id="order-edit" className={`${CARD} group scroll-mt-20`}>
                <summary className="flex cursor-pointer list-none items-center gap-3 px-[22px] py-4 [&::-webkit-details-marker]:hidden">
                  <span className="flex-1 text-base font-semibold text-[var(--oc-ink)]">Засварын хуудасны мэдээлэл засах</span>
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="text-[var(--oc-muted3)] transition-transform group-open:rotate-180"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </summary>
                <div id="order-edit-form" className="scroll-mt-20 border-t border-[var(--oc-line2)] px-[22px] py-5">
                  <OrderForm
                    initial={{
                      id: order.id,
                      branchId: order.branchId,
                      customerId: order.customerId,
                      vehicleId: order.vehicleId,
                      assignedToId: order.assignedToId,
                      scheduledAt: order.scheduledAt,
                      notes: order.notes,
                      isPostpaid: order.isPostpaid,
                      isInternal: order.isInternal,
                    }}
                    branches={branches}
                    customers={customers}
                    vehicles={vehicles}
                    technicians={technicians}
                    backHref="/dashboard/orders"
                    hasPaidPayment={hasPaidPayment}
                    hideBranches={hideBranches}
                    assignmentMode={assignmentMode}
                  />
                </div>
              </details>
            ) : null}
                    </>
                  ),
                },
              ]}
            />
          </main>

          <aside className="order-first lg:order-none flex min-w-0 max-w-full flex-[1_1_320px] flex-col gap-4 lg:max-w-[400px]">
            {allowedTransitions.length > 0 ? (
              <section id="order-status" data-tour="order-status" className={`${CARD} relative scroll-mt-20 px-[22px] py-5`}>
                <h2 className="mb-3.5 text-base font-semibold text-[var(--oc-ink)]">Төлөв</h2>
                <StatusControls
                  orderId={order.id}
                  transitions={allowedTransitions}
                  disabled={!canEditOrder}
                  currentStatus={order.status as OrderStatus}
                  estimatedDurationMinutes={order.estimatedDurationMinutes}
                  serviceItemDurationMinutes={serviceItemDurationMinutes}
                  completeBlockedReason={completeBlockedReason}
                  cancelBlockedReason={
                    orderPayments.some((p) => p.status === "PAID" && lockedPaymentIds.has(p.id))
                      ? PAID_PAYMENT_LOCKED_CANCEL_REASON
                      : null
                  }
                />
              </section>
            ) : null}

            <section data-tour="order-payment" className={`${CARD} flex flex-col gap-3.5 px-[22px] py-5`}>
              <div className="flex items-center gap-2.5">
                <h2 className="flex-1 text-base font-semibold text-[var(--oc-ink)]">Төлбөр</h2>
                {order.isInternal ? null : (
                  <StatusChip tone={PAYMENT_STATUS_TONE[paymentStatus]}>{PAYMENT_STATUS_LABEL[paymentStatus]}</StatusChip>
                )}
              </div>
              {order.isInternal ? (
                <>
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--oc-muted3)]">Нийт дүн</span>
                    <span className="font-plex-mono text-[var(--oc-ink)]">{formatTugrik(order.totalAmount?.toString() ?? "0")}</span>
                  </div>
                  <p className="text-xs text-[var(--oc-muted3)]">{INTERNAL_PAYMENT_NOTE}</p>
                </>
              ) : (
                <>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-[var(--oc-ink)]">Үлдэгдэл</span>
                    {new Prisma.Decimal(remainingAmount).gt(0) ? (
                      <span className="font-plex-mono text-[22px] font-medium text-[var(--oc-ink)]">{formatTugrik(remainingAmount)}</span>
                    ) : (
                      <span className="font-plex-mono text-[22px] font-medium text-[var(--oc-ok)]">✓ {formatTugrik("0")}</span>
                    )}
                  </div>
                  <div className="flex justify-between text-xs text-[var(--oc-muted3)]">
                    <span>
                      Нийт <span className="font-plex-mono">{formatTugrik(order.totalAmount?.toString() ?? "0")}</span>
                    </span>
                    <span>
                      Төлсөн <span className="font-plex-mono">{formatTugrik(order.paidAmount?.toString() ?? "0")}</span>
                    </span>
                  </div>
                  {(orderPayments.length > 0 || canRecordPayments || (canEditPayments && canSettle && paymentStatus !== "PAID")) ? (
                    <div id="order-payments" className="scroll-mt-20">
                      <OrderPaymentsList
                    show="actions"
                    orderId={order.id}
                    payments={orderPayments.map((p) => ({
                      id: p.id,
                      amount: p.amount.toString(),
                      method: p.method,
                      status: p.status,
                      createdAt: p.createdAt.toISOString(),
                      bankId: p.bankId,
                      bankLabel: bankRef(p.bankAccount).bankLabel,
                      settlementId: p.settlementId,
                      locked: lockedPaymentIds.has(p.id),
                    }))}
                    banks={pickerAccounts}
                    canManageAccounts={hasPermission(user, "cash.manage")}
                    cashSessionOpen={cashSessionOpen}
                    remaining={remainingAmount}
                    canRecord={canRecordPayments && canSettle}
                    canReverse={canReversePayments && canSettle}
                    qpayAvailable={canEditPayments && canSettle && paymentStatus !== "PAID" && !branchQpayDisabled}
                    qpayConfigured={qpayReady}
                    pendingQPay={
                      pendingOrderPayment
                        ? {
                            id: pendingOrderPayment.id,
                            qrImage: pendingOrderPayment.qrImage,
                            urls: Array.isArray(pendingOrderPayment.qpayUrls)
                              ? (pendingOrderPayment.qpayUrls as unknown as QPayBankUrl[])
                              : [],
                            amount: pendingOrderPayment.amount.toString(),
                          }
                        : null
                    }
                  />
                    </div>
                  ) : null}
                  {settlementLocked ? <p className="text-xs text-[var(--oc-muted3)]">{POSTPAID_SETTLEMENT_NOTE}</p> : null}
                  <a
                    href="#tab-payment"
                    className="self-start text-[13px] font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]"
                  >
                    Төлбөрийн түүх →
                  </a>
                </>
              )}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

const CARD = "rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)]";
const HEAD_BTN =
  "inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-3.5 text-sm text-[var(--oc-ink)] transition-colors hover:border-[var(--oc-muted4)]";

function KV({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-t border-[var(--oc-line2)] py-[11px]">
      <dt className="w-24 shrink-0 pt-px text-[13px] text-[var(--oc-muted3)]">{label}</dt>
      <dd className="flex min-w-0 flex-1 flex-col gap-0.5 text-[var(--oc-ink)]">{children}</dd>
    </div>
  );
}

const EVENT_DOT = {
  ok: "bg-[var(--oc-ok)]",
  accent: "bg-[var(--oc-accent)]",
  ink: "bg-[var(--oc-ink)]",
  muted: "bg-[var(--oc-muted4)]",
} as const;

function TimelineEvent({
  tone,
  title,
  meta,
  time,
  children,
}: {
  tone: keyof typeof EVENT_DOT;
  title: string;
  meta?: string | null;
  time?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <li className="relative flex gap-3 pb-4 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-3.5 [&:not(:last-child)]:before:bottom-0 [&:not(:last-child)]:before:left-1 [&:not(:last-child)]:before:w-0.5 [&:not(:last-child)]:before:bg-[var(--oc-line2)] [&:not(:last-child)]:before:content-['']">
      <i aria-hidden="true" className={`relative z-[1] mt-[5px] h-2.5 w-2.5 shrink-0 rounded-full ${EVENT_DOT[tone]}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-sm text-[var(--oc-ink)]">
          <b className="font-semibold">{title}</b>
          {meta ? <span className="text-[var(--oc-ink2)]"> · {meta}</span> : null}
        </span>
        {children}
        {time ? <span className="font-plex-mono text-xs text-[var(--oc-muted3)]">{time}</span> : null}
      </div>
    </li>
  );
}

function BuildingIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M8 7h4M8 11h4M8 15h4" />
    </svg>
  );
}

function ContractIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  );
}
