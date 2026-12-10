import { ownOrderWhere } from "@/lib/auth/order-access";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Btn, Chip } from "@/app/_components/landing-ops-ui";
import { StatusChip } from "@/app/_components/status-chip";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE, type OrderStatus } from "@/lib/orders";
import { formatPhone } from "@/lib/phone";
import { AUDIT_ACTION_LABEL, auditEntityLabel } from "@/lib/audit-labels";
import { plateLabel } from "@/lib/vehicle-plate";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth";
import { getBranchVisibility } from "@/lib/branch-visibility";
import { canEdit, canView } from "@/lib/auth/roles";
import { PERMISSIONS, permissionLabel } from "@/lib/auth/permissions";
import { getEmployeeRestrictions } from "@/lib/employees/restrictions";
import { prisma } from "@/lib/prisma";
import { EmployeeForm, EMPLOYEE_FORM_ID } from "../employee-form";
import { DeleteEmployeeButton, ResetPasswordButton } from "./danger-actions";
import { EmployeeRestrictions } from "./employee-restrictions";

export const metadata = {
  title: "Ажилтан засах",
};

// Ажилтны байдлыг нэг харцаар харуулах curated permission жагсаалт (эрхийн
// БҮРЭН жагсаалт биш — ролийн эрхийг системийн админ /system/roles-оос тохируулна).
const QUICK_PERMISSIONS = [
  "orders.view",
  "orders.viewOwn",
  "orders.create",
  "payments.edit",
  "audit.view",
  "employees.view",
] as const;

/** 95 → «1ц 35м», 25016 → «17х 8ц». */
function fmtMinutes(min: number): string {
  if (min < 60) return `${min}м`;
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return d > 0 ? `${d}х ${h}ц` : `${h}ц${m ? ` ${m}м` : ""}`;
}

function formatDateTime(d: Date): string {
  return `${d.toLocaleDateString("mn-MN")} ${d.toLocaleTimeString("mn-MN", { hour: "2-digit", minute: "2-digit" })}`;
}

export default async function EditEmployeePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const me = await requireUser();
  if (!canEdit(me, "employees")) redirect("/dashboard/employees");
  // Энгийн багц (ганц салбар): салбарын талбарыг нууна.
  const { hideBranches, singleBranchId } = await getBranchVisibility(me);

  const { id } = await params;

  const employee = await prisma.user.findFirst({
    where: { id, tenantId: me.tenantId },
    include: { role: { select: { name: true, permissions: true } } },
  });
  if (!employee) notFound();

  // Хязгаарлалт: эзэн болон өөрийг нь хязгаарлахгүй (lib/employees/restrictions.ts).
  const restrictions =
    employee.isOwner || employee.id === me.id || !employee.role
      ? null
      : await getEmployeeRestrictions(me, employee.id);
  const restrictionGroups = restrictions
    ? Array.from(
        PERMISSIONS.filter((p) => restrictions.grantedPermissions.includes(p.code)).reduce((m, p) => {
          const arr = m.get(p.group) ?? [];
          arr.push({ code: p.code, label: p.label });
          m.set(p.group, arr);
          return m;
        }, new Map<string, { code: string; label: string }[]>()),
      ).map(([group, items]) => ({ group, items }))
    : [];
  // Хязгаарлалтын дараах үр дүнтэй эрх (байхгүй бол ролийн эрх).
  const shownPermissions = restrictions?.effectivePermissions ?? employee.role?.permissions ?? [];

  // Идэвхтэй салбарууд + энэ ажилтны одоогийн харьяалал/сонголтод байгаа
  // (боловч хожим идэвхгүй болсон байж болзошгүй) салбаруудыг хамт харуулна.
  const currentBranchIds = [
    ...(employee.branchId ? [employee.branchId] : []),
    ...employee.assignableBranchIds,
  ];

  const [branches, roles] = await Promise.all([
    prisma.branch.findMany({
      where: {
        tenantId: me.tenantId,
        OR: [{ isActive: true }, { id: { in: currentBranchIds } }],
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, district: true, slotCapacity: true },
    }),
    prisma.role.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
  ]);

  const initials =
    `${employee.lastName.slice(0, 1)}${employee.firstName.slice(0, 1)}`.toUpperCase();

  // Тенант админы үүргийг засах боломжгүй (зөвхөн профайлаар нэр/нууц үг солино).
  if (employee.isOwner) {
    return (
      <div className="flex w-full flex-col gap-[18px] p-4 sm:px-8 sm:py-6">
        <EmployeeHeader
          initials={initials}
          name={`${employee.lastName} ${employee.firstName}`}
          chips={<Chip tone="neutral" bordered>Байгууллагын эзэмшигч</Chip>}
          meta={<MetaLine phone={employee.phone} email={employee.email} />}
        />
        <div className={`${CARD} p-5 text-sm text-[var(--oc-ink2)]`}>
          Тенант админы үүрэг, мэдээллийг засах боломжгүй. Тус админ өөрөө{" "}
          <a href="/dashboard/profile" className="font-medium text-[var(--oc-accent-text)] underline hover:text-[var(--oc-ink)]">
            профайлаасаа
          </a>{" "}
          өөрчилнө.
        </div>
      </div>
    );
  }

  // Толгойн мастер ЭСВЭЛ ("item" горимд) аль нэг ажлын мөрийн засварчин.
  const scopeFilter = { tenantId: me.tenantId, ...ownOrderWhere(employee.id) };
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [
    activeJobs,
    completedThisMonth,
    completedTotal,
    durationOrders,
    lastSession,
    createdLog,
    recentLogs,
  ] = await Promise.all([
    prisma.serviceOrder.count({
      where: { ...scopeFilter, status: { in: ["SCHEDULED", "IN_PROGRESS"] } },
    }),
    prisma.serviceOrder.count({
      where: { ...scopeFilter, status: "COMPLETED", completedAt: { gte: monthStart } },
    }),
    prisma.serviceOrder.count({ where: { ...scopeFilter, status: "COMPLETED" } }),
    prisma.serviceOrder.findMany({
      where: { ...scopeFilter, status: "COMPLETED", startedAt: { not: null }, completedAt: { not: null } },
      orderBy: { completedAt: "desc" },
      take: 50,
      select: { startedAt: true, completedAt: true },
    }),
    prisma.userSession.findFirst({
      where: { userId: employee.id },
      orderBy: { lastSeenAt: "desc" },
      select: { lastSeenAt: true },
    }),
    prisma.auditLog.findFirst({
      where: { entity: "User", entityId: employee.id, action: "CREATE" },
      select: { createdAt: true, user: { select: { firstName: true, lastName: true } } },
    }),
    prisma.auditLog.findMany({
      where: { tenantId: me.tenantId, userId: employee.id },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { summary: true, createdAt: true, entity: true, action: true },
    }),
  ]);
  const recentOrders = await prisma.serviceOrder.findMany({
    where: scopeFilter,
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      number: true,
      status: true,
      createdAt: true,
      vehicle: { select: { plate: true, vin: true, make: true, model: true } },
    },
  });
  const canOpenOrders = canView(me, "orders");
  const homeBranch = branches.find((b) => b.id === employee.branchId) ?? null;

  const avgDurationMin =
    durationOrders.length > 0
      ? Math.round(
          durationOrders.reduce(
            (sum, o) => sum + (o.completedAt!.getTime() - o.startedAt!.getTime()) / 60000,
            0,
          ) / durationOrders.length,
        )
      : null;

  const createdBy = createdLog
    ? `${createdLog.user ? `${createdLog.user.lastName} ${createdLog.user.firstName}` : "Систем"} · ${createdLog.createdAt.toLocaleDateString("mn-MN")}`
    : `${employee.createdAt.toLocaleDateString("mn-MN")}`;

  const fullName = `${employee.lastName} ${employee.firstName}`;

  return (
    <div className="flex w-full flex-col gap-[18px] p-4 sm:px-8 sm:py-6">
      <EmployeeHeader
        initials={initials}
        name={fullName}
        chips={
          <>
            <Chip tone={employee.isActive ? "ok" : "neutral"}>{employee.isActive ? "Идэвхтэй" : "Идэвхгүй"}</Chip>
            {employee.role ? <Chip tone="neutral" bordered>{employee.role.name}</Chip> : null}
          </>
        }
        meta={
          <MetaLine
            phone={employee.phone}
            email={employee.email}
            branch={hideBranches ? null : (homeBranch?.name ?? null)}
          />
        }
        actions={
          <Btn type="submit" form={EMPLOYEE_FORM_ID}>
            Хадгалах
          </Btn>
        }
      />

      <div className="flex flex-wrap items-start gap-[18px]">
        <main className="flex min-w-0 flex-[999_1_600px] flex-col">
          <EmployeeForm
            branches={branches}
            hideBranches={hideBranches}
            singleBranchId={singleBranchId}
            roles={roles}
            initial={{
              id: employee.id,
              firstName: employee.firstName,
              lastName: employee.lastName,
              email: employee.email ?? "",
              phone: employee.phone,
              roleId: employee.roleId,
              branchId: employee.branchId,
              assignableBranchIds: employee.assignableBranchIds,
              isActive: employee.isActive,
              activeUntil: employee.activeUntil,
            }}
            accessInfo={{
              lastSeenAt: lastSession ? formatDateTime(lastSession.lastSeenAt) : null,
              createdBy,
            }}
            tabs={{
              roleLabel: hideBranches ? "Үүрэг" : undefined,
              extra: [
                {
                  id: "work",
                  label: "Ажил",
                  badge: activeJobs > 0 ? activeJobs : undefined,
                  content: (
                    <section className={`${CARD} flex flex-col`}>
                      <div className="flex items-center gap-2 border-b border-[var(--oc-line2)] px-5 py-4">
                        <h2 className="flex-1 text-[15px] font-semibold text-[var(--oc-ink)]">Сүүлийн засварын хуудсууд</h2>
                        <span className="text-xs text-[var(--oc-muted3)]">хариуцсан · сүүлийн 10</span>
                      </div>
                      {recentOrders.length === 0 ? (
                        <p className="px-5 py-10 text-center text-sm text-[var(--oc-muted3)]">Хариуцсан засварын хуудас алга.</p>
                      ) : (
                        <ul className="flex flex-col">
                          {recentOrders.map((o) => {
                            const car = o.vehicle ? `${o.vehicle.make ?? ""} ${o.vehicle.model ?? ""}`.trim() : "";
                            const status = o.status as OrderStatus;
                            const inner = (
                              <>
                                <span className="w-[72px] shrink-0 font-plex-mono text-[13px] font-medium text-[var(--oc-ink)]">#{o.number}</span>
                                <span className="flex min-w-0 flex-1 flex-col">
                                  <span className="truncate text-sm text-[var(--oc-ink)]">
                                    {o.vehicle ? (
                                      <span className="font-plex-mono">{plateLabel(o.vehicle.plate, o.vehicle.vin)}</span>
                                    ) : (
                                      "—"
                                    )}
                                    {car ? <span className="text-[var(--oc-muted3)]"> · {car}</span> : null}
                                  </span>
                                  <span className="font-plex-mono text-xs text-[var(--oc-muted3)]">{formatDateTime(o.createdAt)}</span>
                                </span>
                                <StatusChip tone={ORDER_STATUS_TONE[status]}>{ORDER_STATUS_LABEL[status]}</StatusChip>
                              </>
                            );
                            const cls = "flex items-center gap-3 border-t border-[var(--oc-line2)] px-5 py-3 first:border-t-0";
                            return (
                              <li key={o.id}>
                                {canOpenOrders ? (
                                  <Link href={`/dashboard/orders/${o.id}`} className={`${cls} transition-colors hover:bg-[var(--oc-panel2)]`}>
                                    {inner}
                                  </Link>
                                ) : (
                                  <div className={cls}>{inner}</div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  ),
                },
                {
                  id: "permissions",
                  label: "Эрх",
                  content: (
                    <>
                      {employee.role ? (
                        <section className={`${CARD} flex flex-col gap-3 p-5`}>
                          <div className="flex flex-col gap-0.5">
                            <h2 className="text-[15px] font-semibold text-[var(--oc-ink)]">{employee.role.name} — гол эрхүүд</h2>
                            <p className="text-xs text-[var(--oc-muted3)]">
                              Ролийн эрхийг системийн админ тохируулдаг; байгууллагын эзэн Тохиргоо → Ролийн эрхээс өөрчилнө.
                            </p>
                          </div>
                          <ul className="grid gap-2 sm:grid-cols-2">
                            {QUICK_PERMISSIONS.map((code) => {
                              const has = shownPermissions.includes(code);
                              return (
                                <li
                                  key={code}
                                  className="flex items-center gap-2.5 rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2.5 text-[13px]"
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                                      has ? "bg-[var(--oc-ok)]/15 text-[var(--oc-ok)]" : "bg-[var(--oc-line2)] text-[var(--oc-muted3)]"
                                    }`}
                                  >
                                    {has ? "✓" : "✕"}
                                  </span>
                                  <span className={has ? "text-[var(--oc-ink2)]" : "text-[var(--oc-muted3)]"}>{permissionLabel(code)}</span>
                                </li>
                              );
                            })}
                          </ul>
                        </section>
                      ) : (
                        <section className={`${CARD} p-5 text-sm text-[var(--oc-muted3)]`}>
                          Роль оноогоогүй — «Үүрэг» табаас сонгоно уу.
                        </section>
                      )}
                      {restrictions ? (
                        <EmployeeRestrictions
                          employeeId={employee.id}
                          groups={restrictionGroups}
                          initialDenied={restrictions.denied}
                        />
                      ) : null}
                    </>
                  ),
                },
                {
                  id: "activity",
                  label: "Үйлдэл",
                  content: (
                    <section className={`${CARD} flex flex-col gap-3.5 px-[22px] py-5`}>
                      <h2 className="text-[15px] font-semibold text-[var(--oc-ink)]">Сүүлийн үйлдэл</h2>
                      {recentLogs.length === 0 ? (
                        <p className="text-sm text-[var(--oc-muted3)]">Бүртгэгдсэн үйлдэл алга.</p>
                      ) : (
                        <ol className="flex flex-col">
                          {recentLogs.map((log, i) => (
                            <li key={i} className="relative flex gap-3.5 pb-4 last:pb-0">
                              <span aria-hidden="true" className="relative flex w-3 shrink-0 justify-center">
                                <span className="mt-1.5 h-2 w-2 rounded-full bg-[var(--oc-ink)]" />
                                {i < recentLogs.length - 1 ? (
                                  <span className="absolute bottom-[-6px] top-4 w-px bg-[var(--oc-line)]" />
                                ) : null}
                              </span>
                              <span className="flex min-w-0 flex-col">
                                <span className="text-sm font-medium text-[var(--oc-ink)]">
                                  {auditEntityLabel(log.entity)} · {AUDIT_ACTION_LABEL[log.action] ?? log.action}
                                </span>
                                {log.summary ? <span className="text-[13px] text-[var(--oc-ink2)]">{log.summary}</span> : null}
                                <span className="font-plex-mono text-xs text-[var(--oc-muted3)]">{formatDateTime(log.createdAt)}</span>
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </section>
                  ),
                },
                {
                  id: "settings",
                  label: "Тохиргоо",
                  content: (
                    <>
                      <section className={`${CARD} flex flex-wrap items-center gap-x-4 gap-y-2.5 p-5`}>
                        <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
                          <b className="text-sm font-semibold text-[var(--oc-ink)]">Нууц үг шинэчлэх</b>
                          <span className="text-xs leading-[17px] text-[var(--oc-muted3)]">
                            Одоогийн нууц үгийг хүчингүй болгоно. Дараа нэвтрэхдээ утсанд ирэх кодоор шинэ нууц үг үүсгэнэ.
                          </span>
                        </div>
                        <ResetPasswordButton employeeId={employee.id} />
                      </section>
                      <section className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border border-red-500/30 bg-red-500/[0.04] p-5">
                        <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
                          <b className="text-sm font-semibold text-[var(--oc-ink)]">Ажилтныг устгах</b>
                          <span className="text-xs leading-[17px] text-[var(--oc-muted3)]">
                            Засварын хуудастай холбоотой бол устгах боломжгүй — оронд нь «Хандалт» табаас идэвхгүй болгоно уу.
                          </span>
                        </div>
                        <div className="w-full sm:w-auto">
                          <DeleteEmployeeButton employeeId={employee.id} employeeName={fullName} />
                        </div>
                      </section>
                    </>
                  ),
                },
              ],
            }}
          />
        </main>

        <aside className="flex min-w-0 max-w-full flex-[1_1_300px] flex-col gap-4 lg:max-w-[360px]">
          <section className={`${CARD} flex flex-col gap-3.5 p-5`}>
            <h2 className="text-[15px] font-semibold text-[var(--oc-ink)]">Ажлын тойм</h2>
            <div className="grid grid-cols-2 gap-2">
              <StatTile label="Идэвхтэй ажил" value={String(activeJobs)} />
              <StatTile label="Энэ сард" value={String(completedThisMonth)} unit="дууссан" />
              <StatTile label="Дундаж хугацаа" value={avgDurationMin != null ? fmtMinutes(avgDurationMin) : "—"} />
              <StatTile label="Нийт дууссан" value={String(completedTotal)} />
            </div>
          </section>

          <section className={`${CARD} flex flex-col p-5`}>
            <h2 className="pb-1.5 text-[15px] font-semibold text-[var(--oc-ink)]">Хандалт</h2>
            <KV label="Сүүлд нэвтэрсэн">{lastSession ? formatDateTime(lastSession.lastSeenAt) : "Хэзээ ч нэвтрээгүй"}</KV>
            <KV label="Бүртгэсэн">{createdBy}</KV>
            {employee.activeUntil ? <KV label="Хүчинтэй хугацаа">{employee.activeUntil.toLocaleDateString("mn-MN")} хүртэл</KV> : null}
            {!hideBranches && employee.assignableBranchIds.length > 0 ? (
              <KV label="Нэмэлт салбар">
                {branches
                  .filter((b) => employee.assignableBranchIds.includes(b.id))
                  .map((b) => b.name)
                  .join(", ") || "—"}
              </KV>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}

const CARD = "rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)]";

function EmployeeHeader({
  initials,
  name,
  chips,
  meta,
  actions,
}: {
  initials: string;
  name: string;
  chips?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <nav className="flex items-center gap-1.5 text-[13px] text-[var(--oc-muted3)]">
          <Link href="/dashboard/employees" className="transition-colors hover:text-[var(--oc-ink)]">
            Ажилтнууд
          </Link>
          <span>/</span>
          <span className="truncate text-[var(--oc-ink2)]">{name}</span>
        </nav>
        <div className="flex items-center gap-3.5">
          <span
            aria-hidden="true"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[var(--oc-ink)] text-lg font-semibold text-[var(--oc-panel)]"
          >
            {initials}
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[26px] font-semibold leading-tight text-[var(--oc-ink)]">{name}</h1>
              {chips}
            </div>
            {meta}
          </div>
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

function MetaLine({ phone, email, branch }: { phone: string; email: string | null; branch?: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--oc-ink2)]">
      {phone ? <span className="font-plex-mono">{formatPhone(phone)}</span> : null}
      {email ? <span>{email}</span> : null}
      {branch ? <span className="text-[var(--oc-muted3)]">{branch}</span> : null}
    </div>
  );
}

function StatTile({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2.5">
      <span className="text-xs text-[var(--oc-muted3)]">{label}</span>
      <span className="font-plex-mono text-lg font-semibold text-[var(--oc-ink)]">
        {value}
        {unit ? <span className="ml-1 font-sans text-xs font-normal text-[var(--oc-muted3)]">{unit}</span> : null}
      </span>
    </div>
  );
}

function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-t border-[var(--oc-line2)] py-2.5 text-sm first-of-type:border-t-0">
      <span className="shrink-0 text-[var(--oc-muted3)]">{label}</span>
      <span className="min-w-0 text-right text-[var(--oc-ink2)]">{children}</span>
    </div>
  );
}
