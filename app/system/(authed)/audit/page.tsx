import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/app/_components/empty-state";
import { Chip } from "@/app/_components/landing-ops-ui";
import {
  DateRangeFilter,
  FilterSelect,
  ResetFilters,
  SearchBox,
} from "@/app/_components/list-filters";
import { PageHeader } from "@/app/_components/page-header";
import { Pagination } from "@/app/_components/pagination";
import {
  AUDIT_ACTION_LABEL,
  AUDIT_ACTION_TONE,
  AUDIT_ENTITY_LABEL,
  SYSTEM_AUDIT_ENTITY_LABEL,
  auditEntityLabel,
  fmtAuditDate,
  toOptions,
} from "@/lib/audit-labels";
import {
  AUDIT_PAGE_SIZE,
  auditPagination,
  buildCrossTenantAuditWhere,
  buildSystemAuditWhere,
  parseAuditPage,
} from "@/lib/audit-query";
import { redactAuditJson } from "@/lib/audit-redact";
import { extractAuditRefs, humanizeAuditSummary } from "@/lib/audit-summary";
import { requireSuperAdmin } from "@/lib/auth/system";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Аудит лог" };

export const dynamic = "force-dynamic";

type Search = {
  tab?: string;
  q?: string;
  action?: string;
  entity?: string;
  tenantId?: string;
  userId?: string;
  adminId?: string;
  from?: string;
  to?: string;
  page?: string;
};

type Filters = {
  q: string;
  action: string;
  entity: string;
  tenantId: string;
  userId: string;
  adminId: string;
  from: string;
  to: string;
  page: number;
};

const ACTION_OPTIONS = toOptions(AUDIT_ACTION_LABEL);
const SYSTEM_ACTION_OPTIONS = toOptions({
  CREATE: AUDIT_ACTION_LABEL.CREATE,
  UPDATE: AUDIT_ACTION_LABEL.UPDATE,
  DELETE: AUDIT_ACTION_LABEL.DELETE,
  STATUS_CHANGE: AUDIT_ACTION_LABEL.STATUS_CHANGE,
  LOGIN: AUDIT_ACTION_LABEL.LOGIN,
});

const TH =
  "text-left font-plex-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--oc-muted3)] font-medium px-4 py-2.5 whitespace-nowrap";
const TD = "px-4 py-2.5 align-top";

export default async function SystemAuditPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const tab = sp.tab === "system" ? "system" : "tenant";
  const filters: Filters = {
    q: (sp.q ?? "").trim(),
    action: sp.action ?? "",
    entity: sp.entity ?? "",
    tenantId: sp.tenantId ?? "",
    userId: sp.userId ?? "",
    adminId: sp.adminId ?? "",
    from: sp.from ?? "",
    to: sp.to ?? "",
    page: parseAuditPage(sp.page),
  };

  const tabClass = (active: boolean) =>
    `px-4 py-1.5 text-sm transition-colors ${
      active
        ? "bg-[var(--oc-accent)]/20 text-[var(--oc-accent)]"
        : "text-[var(--oc-muted)] hover:bg-white/[0.06]"
    }`;

  return (
    <div className="p-4 sm:p-6 max-w-full flex-1 flex flex-col min-h-0 w-full">
      <PageHeader
        title="Аудит лог"
        description="Бүх байгууллагын ажилчид болон системийн ажилчдын үйлдлийн түүх."
      />

      <div className="flex rounded-lg border border-[var(--oc-line)] overflow-hidden self-start mb-4">
        <Link href="/system/audit?tab=tenant" className={tabClass(tab === "tenant")}>
          Байгууллага
        </Link>
        <Link
          href="/system/audit?tab=system"
          className={`${tabClass(tab === "system")} border-l border-[var(--oc-line)]`}
        >
          Системийн ажилтан
        </Link>
      </div>

      {tab === "tenant" ? <TenantTab f={filters} /> : <SystemTab f={filters} />}
    </div>
  );
}

// --- Байгууллага (AuditLog, бүх тенант) ------------------------------------

async function TenantTab({ f }: { f: Filters }) {
  // Тусдаа async компонент — context-ийг өөрөө тавина (layout/page-ээс өвлөхгүй).
  await requireSuperAdmin();
  const where = buildCrossTenantAuditWhere(f);
  const { skip, take } = auditPagination(f.page);

  const [logs, total, tenants, users] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        tenant: { select: { id: true, name: true } },
        user: { select: { firstName: true, lastName: true, email: true } },
        branch: { select: { name: true } },
      },
    }),
    prisma.auditLog.count({ where }),
    prisma.tenant.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    f.tenantId
      ? prisma.user.findMany({
          where: { tenantId: f.tenantId },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          select: { id: true, firstName: true, lastName: true },
        })
      : Promise.resolve([]),
  ]);

  const refs = logs.map((l) => extractAuditRefs(l.summary ?? ""));
  const orderIds = Array.from(
    new Set([
      ...logs.filter((l) => l.entity === "ServiceOrder").map((l) => l.entityId),
      ...refs.flatMap((r) => r.orderIds),
    ]),
  );
  const itemIds = Array.from(new Set(refs.flatMap((r) => r.itemIds)));
  const serviceIds = Array.from(
    new Set(logs.filter((l) => l.entity === "Service").map((l) => l.entityId)),
  );
  const [orderRows, itemRows, serviceRows] = await Promise.all([
    orderIds.length
      ? prisma.serviceOrder.findMany({
          where: { id: { in: orderIds } },
          select: { id: true, number: true },
        })
      : Promise.resolve([]),
    itemIds.length
      ? prisma.serviceItem.findMany({
          where: { id: { in: itemIds } },
          select: { id: true, description: true },
        })
      : Promise.resolve([]),
    serviceIds.length
      ? prisma.service.findMany({
          where: { id: { in: serviceIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);
  const orderNumbers = new Map(orderRows.map((o) => [o.id, o.number] as const));
  const itemLabels = new Map(itemRows.map((i) => [i.id, i.description] as const));
  const serviceNames = new Map(serviceRows.map((s) => [s.id, s.name] as const));
  const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SearchBox placeholder="Тайлбар, ажилтан, ID..." />
        <FilterSelect
          paramName="tenantId"
          placeholder="Бүх байгууллага"
          searchable
          options={tenants.map((t) => ({ value: t.id, label: t.name }))}
        />
        {f.tenantId ? (
          <FilterSelect
            paramName="userId"
            placeholder="Бүх ажилтан"
            searchable
            options={users.map((u) => ({
              value: u.id,
              label: `${u.lastName} ${u.firstName}`,
            }))}
          />
        ) : null}
        <FilterSelect paramName="action" placeholder="Бүх үйлдэл" options={ACTION_OPTIONS} />
        <FilterSelect
          paramName="entity"
          placeholder="Бүх обьект"
          searchable
          options={toOptions(AUDIT_ENTITY_LABEL)}
        />
        <DateRangeFilter fromParam="from" toParam="to" />
        <ResetFilters
          paramNames={["q", "tenantId", "userId", "action", "entity", "from", "to"]}
        />
      </div>

      {logs.length === 0 ? (
        <EmptyState>Лог олдсонгүй.</EmptyState>
      ) : (
        <TableShell total={total} page={f.page} totalPages={totalPages}>
          <table className="w-full min-w-[1080px]">
            <thead>
              <tr className="border-b border-[var(--oc-line)]">
                {["Огноо", "Байгууллага", "Хэрэглэгч", "Обьект", "Үйлдэл", "Тайлбар"].map(
                  (h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--oc-line)]">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className={`${TD} font-plex-mono text-xs text-[var(--oc-muted2)] whitespace-nowrap`}>
                    {fmtAuditDate(l.createdAt)}
                  </td>
                  <td className={`${TD} text-sm`}>
                    <Link
                      href={`/system/tenants/${l.tenant.id}`}
                      className="text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)] transition-colors"
                    >
                      {l.tenant.name}
                    </Link>
                    {l.branch ? (
                      <div className="text-xs text-[var(--oc-muted4)]">{l.branch.name}</div>
                    ) : null}
                  </td>
                  <td className={`${TD} text-sm text-[var(--oc-ink2)]`}>
                    {l.user ? (
                      <>
                        {l.user.lastName} {l.user.firstName}
                        <div className="text-xs text-[var(--oc-muted4)]">{l.user.email}</div>
                      </>
                    ) : (
                      <span className="text-[var(--oc-muted4)] text-xs">Систем</span>
                    )}
                  </td>
                  <td className={`${TD} text-sm text-[var(--oc-ink2)]`}>
                    {auditEntityLabel(l.entity)}
                    <div className="font-plex-mono text-xs text-[var(--oc-muted4)]">
                      {orderNumbers.has(l.entityId)
                        ? `#${orderNumbers.get(l.entityId)}`
                        : l.entity === "Service" && serviceNames.has(l.entityId)
                          ? serviceNames.get(l.entityId)
                          : `${l.entityId.slice(0, 10)}…`}
                    </div>
                  </td>
                  <td className={TD}>
                    <Chip tone={AUDIT_ACTION_TONE[l.action] ?? "neutral"}>
                      {AUDIT_ACTION_LABEL[l.action] ?? l.action}
                    </Chip>
                  </td>
                  <td className={`${TD} text-sm text-[var(--oc-ink2)]`}>
                    {l.summary
                      ? humanizeAuditSummary(l.summary, { orderNumbers, itemLabels })
                      : "—"}
                    <ChangeDetails before={l.before} after={l.after} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={f.page}
            totalPages={totalPages}
            total={total}
            params={{
              tab: "tenant",
              q: f.q,
              tenantId: f.tenantId,
              userId: f.userId,
              action: f.action,
              entity: f.entity,
              from: f.from,
              to: f.to,
            }}
            tone="danger"
          />
        </TableShell>
      )}
    </>
  );
}

// --- Системийн ажилтан (SystemAuditLog) ------------------------------------

async function SystemTab({ f }: { f: Filters }) {
  await requireSuperAdmin();
  const where = buildSystemAuditWhere(f);
  const { skip, take } = auditPagination(f.page);

  const [logs, total, admins, tenants] = await Promise.all([
    prisma.systemAuditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        admin: { select: { firstName: true, lastName: true, email: true, kind: true } },
      },
    }),
    prisma.systemAuditLog.count({ where }),
    prisma.superAdmin.findMany({
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true, firstName: true, lastName: true, kind: true },
    }),
    prisma.tenant.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  // tenantId нь FK-гүй (tenant устсан ч түүх үлдэнэ) — нэрийг жагсаалтаас тааруулна.
  const tenantNames = new Map(tenants.map((t) => [t.id, t.name] as const));
  const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SearchBox placeholder="Тайлбар, ажилтан, ID..." />
        <FilterSelect
          paramName="adminId"
          placeholder="Бүх ажилтан"
          searchable
          options={admins.map((a) => ({
            value: a.id,
            label: `${a.lastName} ${a.firstName} · ${a.kind === "ROOT" ? "Админ" : "Ажилтан"}`,
          }))}
        />
        <FilterSelect
          paramName="tenantId"
          placeholder="Бүх байгууллага"
          searchable
          options={tenants.map((t) => ({ value: t.id, label: t.name }))}
        />
        <FilterSelect
          paramName="action"
          placeholder="Бүх үйлдэл"
          options={SYSTEM_ACTION_OPTIONS}
        />
        <FilterSelect
          paramName="entity"
          placeholder="Бүх обьект"
          options={toOptions(SYSTEM_AUDIT_ENTITY_LABEL)}
        />
        <DateRangeFilter fromParam="from" toParam="to" />
        <ResetFilters
          paramNames={["q", "adminId", "tenantId", "action", "entity", "from", "to"]}
        />
      </div>

      {logs.length === 0 ? (
        <EmptyState>Лог олдсонгүй.</EmptyState>
      ) : (
        <TableShell total={total} page={f.page} totalPages={totalPages}>
          <table className="w-full min-w-[1080px]">
            <thead>
              <tr className="border-b border-[var(--oc-line)]">
                {["Огноо", "Ажилтан", "Байгууллага", "Обьект", "Үйлдэл", "Тайлбар", "IP"].map(
                  (h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--oc-line)]">
              {logs.map((l) => {
                const tenantName = l.tenantId ? tenantNames.get(l.tenantId) : undefined;
                const entityHref =
                  l.entity === "Tenant" && tenantNames.has(l.entityId)
                    ? `/system/tenants/${l.entityId}`
                    : null;
                return (
                  <tr key={l.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className={`${TD} font-plex-mono text-xs text-[var(--oc-muted2)] whitespace-nowrap`}>
                      {fmtAuditDate(l.createdAt)}
                    </td>
                    <td className={`${TD} text-sm text-[var(--oc-ink2)]`}>
                      <div className="flex items-center gap-2">
                        <span>
                          {l.admin.lastName} {l.admin.firstName}
                        </span>
                        <Chip tone={l.admin.kind === "ROOT" ? "danger" : "neutral"}>
                          {l.admin.kind === "ROOT" ? "Админ" : "Ажилтан"}
                        </Chip>
                      </div>
                      <div className="text-xs text-[var(--oc-muted4)]">{l.admin.email}</div>
                    </td>
                    <td className={`${TD} text-sm`}>
                      {!l.tenantId ? (
                        <span className="text-[var(--oc-muted4)]">—</span>
                      ) : tenantName ? (
                        <Link
                          href={`/system/tenants/${l.tenantId}`}
                          className="text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)] transition-colors"
                        >
                          {tenantName}
                        </Link>
                      ) : (
                        <span className="text-[var(--oc-muted4)] text-xs">
                          Устсан · {l.tenantId.slice(0, 10)}…
                        </span>
                      )}
                    </td>
                    <td className={`${TD} text-sm text-[var(--oc-ink2)]`}>
                      {entityHref ? (
                        <Link
                          href={entityHref}
                          className="text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)] transition-colors"
                        >
                          {auditEntityLabel(l.entity)}
                        </Link>
                      ) : (
                        auditEntityLabel(l.entity)
                      )}
                      <div className="font-plex-mono text-xs text-[var(--oc-muted4)]">
                        {l.entityId.slice(0, 10)}…
                      </div>
                    </td>
                    <td className={TD}>
                      <Chip tone={AUDIT_ACTION_TONE[l.action] ?? "neutral"}>
                        {AUDIT_ACTION_LABEL[l.action] ?? l.action}
                      </Chip>
                    </td>
                    <td className={`${TD} text-sm text-[var(--oc-ink2)]`}>
                      {l.summary ?? "—"}
                      <ChangeDetails before={l.before} after={l.after} />
                    </td>
                    <td className={`${TD} font-plex-mono text-xs text-[var(--oc-muted3)] whitespace-nowrap`}>
                      {l.ipAddress ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pagination
            page={f.page}
            totalPages={totalPages}
            total={total}
            params={{
              tab: "system",
              q: f.q,
              adminId: f.adminId,
              tenantId: f.tenantId,
              action: f.action,
              entity: f.entity,
              from: f.from,
              to: f.to,
            }}
            tone="danger"
          />
        </TableShell>
      )}
    </>
  );
}

// --- Туслах ----------------------------------------------------------------

function TableShell({
  total,
  page,
  totalPages,
  children,
}: {
  total: number;
  page: number;
  totalPages: number;
  children: ReactNode;
}) {
  return (
    <div className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] overflow-hidden flex-1 min-h-0 flex flex-col">
      <div className="px-4 py-2.5 border-b border-[var(--oc-line)] font-plex-mono text-xs text-[var(--oc-muted3)]">
        Нийт {total.toLocaleString("mn-MN")} бичлэг · {page}/{totalPages} хуудас
      </div>
      <div className="overflow-auto flex-1 min-h-0">{children}</div>
    </div>
  );
}

function ChangeDetails({ before, after }: { before: unknown; after: unknown }) {
  if (before == null && after == null) return null;
  const block = (label: string, value: unknown) =>
    value == null ? null : (
      <div className="min-w-0 flex-1">
        <div className="font-plex-mono text-[10px] uppercase tracking-[0.08em] text-[var(--oc-muted4)] mb-1">
          {label}
        </div>
        <pre className="font-plex-mono text-[11px] leading-relaxed text-[var(--oc-muted2)] bg-black/20 light:bg-zinc-100 rounded-md p-2 overflow-x-auto max-h-64 whitespace-pre-wrap break-all">
          {JSON.stringify(redactAuditJson(value), null, 2)}
        </pre>
      </div>
    );
  return (
    <details className="mt-1.5 group">
      <summary className="cursor-pointer select-none text-xs text-[var(--oc-muted3)] hover:text-[var(--oc-ink2)]">
        Дэлгэрэнгүй
      </summary>
      <div className="mt-2 flex flex-col lg:flex-row gap-2 max-w-[640px]">
        {block("Өмнө", before)}
        {block("Дараа", after)}
      </div>
    </details>
  );
}
