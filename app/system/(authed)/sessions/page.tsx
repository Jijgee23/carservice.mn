import Link from "next/link";
import { Prisma } from "@/app/generated/prisma/client";
import { EmptyState } from "@/app/_components/empty-state";
import { FilterSelect, ResetFilters, SearchBox } from "@/app/_components/list-filters";
import { PageHeader } from "@/app/_components/page-header";
import { Pagination } from "@/app/_components/pagination";
import { loginDeviceLabel, loginLocationUrl } from "@/lib/auth/login-device";
import {
  type SessionStatus,
  deviceLabel,
  sessionStatus,
} from "@/lib/auth/user-session";
import { requireSuperAdmin } from "@/lib/auth/system";
import { buildMeta, getPageInfo } from "@/lib/pagination";
import { formatPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Нэвтрэлт / Төхөөрөмж" };

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<SessionStatus, string> = {
  active: "Идэвхтэй",
  revoked: "Гарсан",
  expired: "Дууссан",
};
const STATUS_BADGE: Record<SessionStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 light:bg-emerald-100 light:border-emerald-300 light:text-emerald-700",
  revoked: "bg-zinc-500/15 text-zinc-300 border border-zinc-500/25 light:bg-zinc-100 light:border-zinc-300 light:text-zinc-600",
  expired: "bg-red-500/10 text-red-400 border border-red-500/20 light:bg-red-100 light:border-red-300 light:text-red-700",
};

const PLATFORM_LABEL: Record<string, string> = { IOS: "iOS", ANDROID: "Android", WEB: "Вэб" };

function fmt(d: Date | null): string {
  if (!d) return "—";
  return d.toLocaleString("mn-MN", {
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

type Tab = "web" | "mobile" | "userapp";

const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: "web", label: "Вэб", hint: "Ажилтны вэб (хөтөч) нэвтрэлт" },
  { key: "mobile", label: "Мобайл апп", hint: "Ажилтны мобайл аппын нэвтрэлт" },
  { key: "userapp", label: "Хэрэглэгчийн апп", hint: "Хэрэглэгчийн (жолоочийн) аппын нэвтрэлт" },
];

type StaffRow = {
  id: string;
  device: string;
  ip: string | null;
  at: Date;
  mapUrl: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  user: {
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
    tenant: { name: string };
  };
};

type Search = {
  tab?: string;
  q?: string;
  tenantId?: string;
  page?: string;
};

export default async function SystemSessionsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await requireSuperAdmin();
  const sp = await searchParams;
  // Хуучин холбоос: staff → web, customer → userapp.
  const tab: Tab =
    sp.tab === "mobile"
      ? "mobile"
      : sp.tab === "userapp" || sp.tab === "customer"
        ? "userapp"
        : "web";
  const q = sp.q ?? "";
  const tenantId = sp.tenantId ?? "";
  const { page, pageSize, skip, take } = getPageInfo(sp.page);


  return (
    <div className="p-4 sm:p-6 max-w-full flex-1 flex flex-col min-h-0 w-full">
      <PageHeader
        title="Нэвтрэлт / Төхөөрөмж"
        description="Вэб, ажилтны мобайл апп болон хэрэглэгчийн аппаар нэвтэрсэн түүх."
      />

      {/* Таб */}
      <div className="flex rounded-lg border border-[var(--oc-line)] overflow-hidden self-start mb-4">
        {TABS.map((t, i) => (
          <Link
            key={t.key}
            href={`/system/sessions?tab=${t.key}`}
            title={t.hint}
            className={`px-4 py-1.5 text-sm transition-colors ${
              i > 0 ? "border-l border-[var(--oc-line)]" : ""
            } ${
              tab === t.key
                ? "bg-[var(--oc-accent)]/20 text-[var(--oc-accent)]"
                : "text-[var(--oc-muted)] hover:bg-white/[0.06]"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "userapp" ? (
        <CustomerTab q={q} page={page} pageSize={pageSize} skip={skip} take={take} />
      ) : (
        <StaffTab
          source={tab}
          q={q}
          tenantId={tenantId}
          page={page}
          pageSize={pageSize}
          skip={skip}
          take={take}
        />
      )}
    </div>
  );
}

async function StaffTab({
  source,
  q,
  tenantId,
  page,
  pageSize,
  skip,
  take,
}: {
  source: "web" | "mobile";
  q: string;
  tenantId: string;
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}) {
  await requireSuperAdmin();
  const userWhere: Prisma.UserWhereInput = {};
  if (tenantId) userWhere.tenantId = tenantId;
  if (q) {
    userWhere.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
    ];
  }
  const userSelect = {
    firstName: true,
    lastName: true,
    email: true,
    phone: true,
    tenant: { select: { name: true } },
  } as const;
  const tenantsQuery = prisma.tenant.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  let rows: StaffRow[];
  let total: number;
  let tenants: { id: string; name: string }[];

  if (source === "web") {
    const where: Prisma.UserSessionWhereInput = { user: userWhere };
    const [t, list, count] = await Promise.all([
      tenantsQuery,
      prisma.userSession.findMany({
        where,
        orderBy: { lastSeenAt: "desc" },
        skip,
        take,
        select: {
          id: true,
          userAgent: true,
          ip: true,
          createdAt: true,
          expiresAt: true,
          revokedAt: true,
          user: { select: userSelect },
        },
      }),
      prisma.userSession.count({ where }),
    ]);
    tenants = t;
    total = count;
    rows = list.map((r) => ({
      id: r.id,
      device: deviceLabel(r.userAgent),
      ip: r.ip,
      at: r.createdAt,
      mapUrl: null,
      expiresAt: r.expiresAt,
      revokedAt: r.revokedAt,
      user: r.user,
    }));
  } else {
    // Rotation хэлхээний зөвхөн сүүлчийн холбоос = нэг нэвтрэлт (дундын мөрүүд нь түүх биш).
    const where: Prisma.RefreshTokenWhereInput = { user: userWhere, replacedById: null };
    const [t, list, count] = await Promise.all([
      tenantsQuery,
      prisma.refreshToken.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
        select: {
          id: true,
          userAgent: true,
          ip: true,
          createdAt: true,
          lastUsedAt: true,
          expiresAt: true,
          revokedAt: true,
          deviceType: true,
          deviceModel: true,
          deviceOs: true,
          deviceBrand: true,
          deviceOsVersion: true,
          latitude: true,
          longitude: true,
          user: { select: userSelect },
        },
      }),
      prisma.refreshToken.count({ where }),
    ]);
    tenants = t;
    total = count;
    rows = list.map((r) => ({
      id: r.id,
      device: loginDeviceLabel(r) ?? deviceLabel(r.userAgent),
      ip: r.ip,
      at: r.lastUsedAt ?? r.createdAt,
      mapUrl: loginLocationUrl(r.latitude, r.longitude),
      expiresAt: r.expiresAt,
      revokedAt: r.revokedAt,
      user: r.user,
    }));
  }
  const headers =
    source === "web"
      ? ["Байгууллага", "Ажилтан", "Утас", "Төхөөрөмж", "IP", "Нэвтэрсэн", "Төлөв"]
      : ["Байгууллага", "Ажилтан", "Утас", "Төхөөрөмж", "IP", "Байршил", "Сүүлд идэвхтэй", "Төлөв"];
  const meta = buildMeta(total, page, pageSize);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SearchBox placeholder="Нэр, имэйл, утас..." />
        <FilterSelect
          paramName="tenantId"
          placeholder="Бүх байгууллага"
          searchable
          options={tenants.map((t) => ({ value: t.id, label: t.name }))}
        />
        <ResetFilters paramNames={["q", "tenantId"]} />
      </div>

      {rows.length === 0 ? (
        <Empty />
      ) : (
        <div className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead>
              <tr className="border-b border-[var(--oc-line2)]">
                {headers.map((h) => (
                  <th key={h} className="text-left text-xs text-[var(--oc-muted3)] font-medium px-5 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = sessionStatus(r);
                return (
                  <tr key={r.id} className="border-b border-[var(--oc-line2)] last:border-0">
                    <td className="px-5 py-3 text-sm text-[var(--oc-muted)]">
                      {r.user.tenant.name}
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-sm text-[var(--oc-ink2)]">
                        {r.user.lastName} {r.user.firstName}
                      </div>
                      <div className="text-xs text-[var(--oc-muted3)]">{r.user.email}</div>
                    </td>
                    <td className="px-5 py-3 text-sm text-[var(--oc-muted)] tabular-nums">
                      {r.user.phone ? formatPhone(r.user.phone) : "—"}
                    </td>
                    <td className="px-5 py-3 text-sm text-[var(--oc-muted)]">
                      {r.device}
                    </td>
                    <td className="px-5 py-3 text-xs text-[var(--oc-muted3)] tabular-nums">
                      {r.ip ?? "—"}
                    </td>
                    {source === "mobile" && (
                      <td className="px-5 py-3 text-xs text-[var(--oc-muted3)]">
                        {r.mapUrl ? (
                          <a
                            href={r.mapUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[var(--oc-accent)] hover:underline"
                          >
                            Газрын зураг
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td className="px-5 py-3 text-xs text-[var(--oc-muted3)] tabular-nums whitespace-nowrap">
                      {fmt(r.at)}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`text-xs px-2.5 py-1 rounded-full ${STATUS_BADGE[st]}`}>
                        {STATUS_LABEL[st]}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        page={meta.page}
        totalPages={meta.totalPages}
        total={meta.total}
        params={{ tab: source, q, tenantId }}
        tone="danger"
      />
    </>
  );
}

async function CustomerTab({
  q,
  page,
  pageSize,
  skip,
  take,
}: {
  q: string;
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}) {
  await requireSuperAdmin();
  const accountWhere: Prisma.AccountWhereInput = {};
  if (q) {
    accountWhere.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
    ];
  }
  const where: Prisma.AccountLoginWhereInput = q ? { account: accountWhere } : {};

  const [rows, total] = await Promise.all([
    prisma.accountLogin.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        method: true,
        deviceType: true,
        deviceBrand: true,
        deviceModel: true,
        deviceOs: true,
        deviceOsVersion: true,
        userAgent: true,
        ip: true,
        createdAt: true,
        account: { select: { name: true, phone: true } },
      },
    }),
    prisma.accountLogin.count({ where }),
  ]);
  const meta = buildMeta(total, page, pageSize);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SearchBox placeholder="Нэр, утас..." />
        <ResetFilters paramNames={["q"]} />
      </div>

      {rows.length === 0 ? (
        <EmptyState>
          Бичлэг алга. Хэрэглэгчийн аппын нэвтрэлт 2026-12-30-наас хойш бүртгэгдэж эхэлсэн.
        </EmptyState>
      ) : (
        <div className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead>
              <tr className="border-b border-[var(--oc-line2)]">
                {["Хэрэглэгч", "Утас", "Төрөл", "Төхөөрөмж", "OS", "Арга", "IP", "Нэвтэрсэн"].map((h) => (
                  <th key={h} className="text-left text-xs text-[var(--oc-muted3)] font-medium px-5 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                // Хуучин апп төхөөрөмжийн талбар илгээдэггүй — тэр үед user-agent-аас таамаглана.
                const device =
                  [r.deviceBrand, r.deviceModel].filter(Boolean).join(" ") ||
                  (r.userAgent ? deviceLabel(r.userAgent) : "—");
                const os = [r.deviceOs, r.deviceOsVersion].filter(Boolean).join(" ") || "—";
                return (
                  <tr key={r.id} className="border-b border-[var(--oc-line2)] last:border-0">
                    <td className="px-5 py-3 text-sm text-[var(--oc-ink2)]">
                      {r.account.name?.trim() || "—"}
                    </td>
                    <td className="px-5 py-3 text-sm text-[var(--oc-muted)] tabular-nums">
                      {formatPhone(r.account.phone)}
                    </td>
                    <td className="px-5 py-3 text-sm text-[var(--oc-muted)]">
                      {r.deviceType ? PLATFORM_LABEL[r.deviceType] : "—"}
                    </td>
                    <td className="px-5 py-3 text-sm text-[var(--oc-muted)]">{device}</td>
                    <td className="px-5 py-3 text-sm text-[var(--oc-muted)]">{os}</td>
                    <td className="px-5 py-3 text-xs text-[var(--oc-muted3)]">
                      {r.method === "PASSWORD" ? "Нууц үг" : "Код (OTP)"}
                    </td>
                    <td className="px-5 py-3 text-xs text-[var(--oc-muted3)] tabular-nums">
                      {r.ip ?? "—"}
                    </td>
                    <td className="px-5 py-3 text-xs text-[var(--oc-muted3)] tabular-nums whitespace-nowrap">
                      {fmt(r.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        page={meta.page}
        totalPages={meta.totalPages}
        total={meta.total}
        params={{ tab: "userapp", q }}
        tone="danger"
      />
    </>
  );
}

function Empty() {
  return (
    <EmptyState>Бичлэг алга.</EmptyState>
  );
}
