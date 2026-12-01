// P7-B1 — audit `where`/pagination builder, extracted from
// `app/dashboard/audit/page.tsx` so both the web page and
// `GET /api/v1/audit` filter identically. Pure: no Prisma client calls.

import type { Prisma } from "@/app/generated/prisma/client";

export const AUDIT_PAGE_SIZE = 50;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type AuditRangeParamError = { field: string; message: string };

/**
 * Validates the `from`/`to` query params for `GET /api/v1/audit`: both
 * optional, but if present must be `YYYY-MM-DD` and `from <= to`. Mirrors
 * `lib/reports.ts`'s `validateReportRangeParams` shape/style.
 */
export function validateAuditRangeParams(searchParams: {
  from?: string | null;
  to?: string | null;
}): AuditRangeParamError | null {
  const from = searchParams.from ?? undefined;
  const to = searchParams.to ?? undefined;

  for (const [field, value] of [["from", from], ["to", to]] as const) {
    if (value != null && !DATE_RE.test(value)) {
      return { field, message: `${field} нь YYYY-MM-DD хэлбэртэй байна.` };
    }
  }

  if (from && to) {
    const fromDate = new Date(`${from}T00:00:00`);
    const toDate = new Date(`${to}T00:00:00`);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      return { field: "from", message: "Огноо буруу байна." };
    }
    if (fromDate.getTime() > toDate.getTime()) {
      return { field: "to", message: "to нь from-оос хойш байх ёстой." };
    }
  }

  return null;
}

export type AuditQueryFilters = {
  q?: string;
  action?: string;
  entity?: string;
  userId?: string;
  /** Inclusive, local calendar date (`YYYY-MM-DD`). */
  from?: string;
  /** Inclusive, local calendar date (`YYYY-MM-DD`). */
  to?: string;
};

/**
 * Builds the tenant-scoped `AuditLog` `where` clause from raw (already
 * trimmed/validated) filter strings. `from`/`to` are parsed as local-date
 * boundaries (start of day / end of day), matching the web `DatePicker`'s
 * `from`/`to` semantics elsewhere in the app.
 */
export function buildAuditWhere(
  tenantId: string,
  filters: AuditQueryFilters,
): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = { tenantId };
  if (filters.action) {
    where.action = filters.action as Prisma.EnumAuditActionFilter["equals"];
  }
  if (filters.entity) where.entity = filters.entity;
  if (filters.userId) where.userId = filters.userId;
  if (filters.q) {
    where.OR = [
      { summary: { contains: filters.q, mode: "insensitive" } },
      { entityId: { contains: filters.q } },
    ];
  }
  const createdAt = dateRange(filters);
  if (createdAt) where.createdAt = createdAt;
  return where;
}

function dateRange(filters: {
  from?: string;
  to?: string;
}): Prisma.DateTimeFilter | undefined {
  const from = filters.from && DATE_RE.test(filters.from) ? filters.from : "";
  const to = filters.to && DATE_RE.test(filters.to) ? filters.to : "";
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
    ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
  };
}

const AUDIT_ACTIONS = new Set([
  "CREATE",
  "UPDATE",
  "DELETE",
  "STATUS_CHANGE",
  "PAYMENT_CHANGE",
  "STOCK_CHANGE",
  "ITEM_ADDED",
  "ITEM_REMOVED",
  "ITEM_UPDATED",
  "ITEM_CANCELLED",
  "ITEM_STATUS_CHANGE",
  "LOGIN",
  "LOGOUT",
  "OTHER",
]);

function actionOrUndefined(
  action: string | undefined,
): Prisma.EnumAuditActionFilter["equals"] | undefined {
  return action && AUDIT_ACTIONS.has(action)
    ? (action as Prisma.EnumAuditActionFilter["equals"])
    : undefined;
}

export type CrossTenantAuditFilters = AuditQueryFilters & { tenantId?: string };

/**
 * `/system/audit` (super admin) — бүх тенантын `AuditLog`. `tenantId` сонгох нь заавал биш.
 * `q` нь тайлбар/entityId-ээс гадна ажилтны нэр/имэйлээр хайна.
 */
export function buildCrossTenantAuditWhere(
  filters: CrossTenantAuditFilters,
): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (filters.tenantId) where.tenantId = filters.tenantId;
  const action = actionOrUndefined(filters.action);
  if (action) where.action = action;
  if (filters.entity) where.entity = filters.entity;
  if (filters.userId) where.userId = filters.userId;
  if (filters.q) {
    const q = filters.q;
    where.OR = [
      { summary: { contains: q, mode: "insensitive" } },
      { entityId: { contains: q } },
      { user: { firstName: { contains: q, mode: "insensitive" } } },
      { user: { lastName: { contains: q, mode: "insensitive" } } },
      { user: { email: { contains: q, mode: "insensitive" } } },
    ];
  }
  const createdAt = dateRange(filters);
  if (createdAt) where.createdAt = createdAt;
  return where;
}

export type SystemAuditFilters = {
  q?: string;
  action?: string;
  entity?: string;
  adminId?: string;
  tenantId?: string;
  from?: string;
  to?: string;
};

/** `/system/audit` — системийн ажилтны (SuperAdmin ROOT/STAFF) `SystemAuditLog`. */
export function buildSystemAuditWhere(
  filters: SystemAuditFilters,
): Prisma.SystemAuditLogWhereInput {
  const where: Prisma.SystemAuditLogWhereInput = {};
  if (filters.adminId) where.adminId = filters.adminId;
  if (filters.tenantId) where.tenantId = filters.tenantId;
  const action = actionOrUndefined(filters.action);
  if (action) where.action = action;
  if (filters.entity) where.entity = filters.entity;
  if (filters.q) {
    const q = filters.q;
    where.OR = [
      { summary: { contains: q, mode: "insensitive" } },
      { entityId: { contains: q } },
      { admin: { firstName: { contains: q, mode: "insensitive" } } },
      { admin: { lastName: { contains: q, mode: "insensitive" } } },
      { admin: { email: { contains: q, mode: "insensitive" } } },
    ];
  }
  const createdAt = dateRange(filters);
  if (createdAt) where.createdAt = createdAt;
  return where;
}

/** Parses a `page` query/search-param string to a page number, 1 or greater. */
export function parseAuditPage(pageStr: string | undefined): number {
  return Math.max(1, Number.parseInt(pageStr ?? "1", 10) || 1);
}

export type AuditPagination = {
  page: number;
  skip: number;
  take: number;
  pageSize: number;
};

/** `page` → Prisma `skip`/`take`, fixed at `AUDIT_PAGE_SIZE`. */
export function auditPagination(page: number): AuditPagination {
  return {
    page,
    skip: (page - 1) * AUDIT_PAGE_SIZE,
    take: AUDIT_PAGE_SIZE,
    pageSize: AUDIT_PAGE_SIZE,
  };
}
