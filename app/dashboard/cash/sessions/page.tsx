import Link from "next/link";
import { redirect } from "next/navigation";
import { Prisma } from "@/app/generated/prisma/client";
import { Chip } from "@/app/_components/landing-ops-ui";
import { FilterSelect, ResetFilters } from "@/app/_components/list-filters";
import { EmptyState } from "@/app/_components/page-header";
import { Pagination } from "@/app/_components/pagination";
import { requireUser } from "@/lib/auth";
import { getBranchVisibility } from "@/lib/branch-visibility";
import { hasPermission } from "@/lib/auth/roles";
import { effectiveBranchScope } from "@/lib/cash/scope";
import { bookingDateKey } from "@/lib/booking-time";
import { CashError } from "@/lib/cash/rules";
import { isCashSessionRequired } from "@/lib/cash/session-required";
import { getCurrentSession, getLastClosedSessions, getSessionPeriodSummary, listSessions, type SessionPeriodSummary } from "@/lib/cash/session";
import { formatTugrik } from "@/lib/orders";
import { prisma } from "@/lib/prisma";
import { CashRangeFilter } from "../cash-range-filter";
import { withCashRow } from "./method-breakdown";
import { RegisterCard } from "./register-card";
import { DiffBadge, durationText, fmtDateTime, fmtTime } from "./session-format";

export const metadata = {
  title: "Кассын ээлж",
};

type SearchParams = {
  dateFrom?: string;
  dateTo?: string;
  branchId?: string;
  status?: string;
  range?: string;
  page?: string;
};

const PAGE_SIZE = 50;

/** Total takings of a shift: income summed over every method (CASH row synthesised when there are no cash entries). */
function totalIncome(s: Parameters<typeof withCashRow>[0]): string {
  return withCashRow(s).reduce((sum, r) => sum.plus(r.income), new Prisma.Decimal(0)).toString();
}

/** Same calendar day (UB time) → only the closing time; otherwise the full timestamp. */
function closedLabel(openedAt: string, closedAt: string): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Ulaanbaatar" });
  return day(openedAt) === day(closedAt) ? fmtTime(closedAt) : fmtDateTime(closedAt);
}

function nowMs(): number {
  return Date.now();
}

/** Хугацааны нэгдсэн дүн: шүүлтүүрт таарах БҮХ ээлж (хуудаслалтаас үл хамаарна). */
function PeriodSummary({ summary }: { summary: SessionPeriodSummary }) {
  const tile = (label: string, value: React.ReactNode, sub?: React.ReactNode, tone = "text-[var(--oc-ink)]") => (
    <div className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 py-3 min-w-0">
      <div className="text-xs text-[var(--oc-muted3)]">{label}</div>
      <div className={`text-lg font-semibold tabular-nums truncate ${tone}`}>{value}</div>
      {sub ? <div className="text-xs text-[var(--oc-muted3)] truncate">{sub}</div> : null}
    </div>
  );
  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4" aria-label="Хугацааны нэгтгэл">
      {tile("Ээлж", summary.sessionCount.toLocaleString("mn-MN"), summary.openCount > 0 ? `${summary.openCount} нээлттэй` : "бүгд хаагдсан")}
      {tile("Нийт орлого", formatTugrik(summary.income), "бүх төлбөрийн арга")}
      {tile("Нийт зарлага", formatTugrik(summary.expense), `цэвэр ${formatTugrik(summary.net)}`)}
      {tile(
        "Дутуу",
        summary.shortageCount > 0 ? `−${formatTugrik(summary.shortage)}` : "0₮",
        `${summary.shortageCount} ээлжид`,
        summary.shortageCount > 0 ? "text-red-400 light:text-red-600" : "text-[var(--oc-ink)]",
      )}
      {tile(
        "Илүү",
        summary.overageCount > 0 ? `+${formatTugrik(summary.overage)}` : "0₮",
        `${summary.overageCount} ээлжид`,
        summary.overageCount > 0 ? "text-[var(--oc-warn)]" : "text-[var(--oc-ink)]",
      )}
    </div>
  );
}

export default async function CashSessionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  if (!hasPermission(user, "cash.manage")) redirect("/dashboard");
  // Энгийн багц (ганц салбар): салбарын нэр, шүүлтүүр, баганыг нууна.
  const { hideBranches } = await getBranchVisibility(user);
  const sp = await searchParams;

  // Same range contract as the other cash lists: explicit dateFrom/dateTo or range=all; otherwise default to this month.
  const today = bookingDateKey(new Date());
  const hasRange = sp.dateFrom !== undefined || sp.dateTo !== undefined || sp.range === "all";
  if (!hasRange) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) qs.set(k, v);
    qs.set("dateFrom", `${today.slice(0, 8)}01`);
    qs.set("dateTo", today);
    redirect(`/dashboard/cash/sessions?${qs.toString()}`);
  }
  const dateFrom = sp.dateFrom ?? "";
  const dateTo = sp.dateTo ?? "";
  const pageNum = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  // Server-pinned scope ignores ?branchId, so the selector is only for all-branch users.
  const scopeBranchId = effectiveBranchScope(user, undefined);
  const status = sp.status === "OPEN" || sp.status === "CLOSED" ? sp.status : null;
  const filters = { from: dateFrom || null, to: dateTo || null, branchId: sp.branchId || null, status };

  const branches = await prisma.branch.findMany({
    where: { tenantId: user.tenantId, isActive: true, ...(scopeBranchId ? { id: scopeBranchId } : {}) },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  // A hand-edited ?dateFrom=2026-02-31 must show a message, not the error boundary.
  const invalidDate = (error: unknown) => {
    if (error instanceof CashError && error.code === "CASH_DATE_INVALID") return null;
    throw error;
  };
  const [result, summary, currents, lastClosed, required] = await Promise.all([
    listSessions({ actor: user, filters, skip: (pageNum - 1) * PAGE_SIZE, take: PAGE_SIZE }).catch(invalidDate),
    getSessionPeriodSummary({ actor: user, filters }).catch(invalidDate),
    Promise.all(branches.map((b) => getCurrentSession({ actor: user, branchId: b.id }))),
    getLastClosedSessions({ actor: user, branchIds: branches.map((b) => b.id) }),
    isCashSessionRequired(user.tenantId),
  ]);
  const now = nowMs();
  const openCount = currents.filter(Boolean).length;

  const header = (
    <div className="mb-5 flex flex-col gap-1">
      <h1 className="text-2xl font-semibold text-[var(--oc-ink)]">Кассын ээлж</h1>
      <p className="text-sm text-[var(--oc-muted3)] max-w-3xl">
        Ээлжийн эхэнд кассаа нээж эхний үлдэгдлээ оруулна. Ээлжийн төгсгөлд бэлэн мөнгөө тоолж хаана. Ээлж нээлттэй үед бүртгэсэн бүх төлбөр (бэлэн, карт,
        данс, QPay) тухайн ээлжид хамаарна.
      </p>
    </div>
  );

  if (!result || !summary) {
    return (
      <div className="p-4 sm:p-6 max-w-full flex-1 flex flex-col min-h-0 w-full">
        {header}
        <EmptyState title="Огноо буруу байна" description="Шүүлтүүрийн огноог YYYY-MM-DD хэлбэрээр зөв оруулна уу." />
      </div>
    );
  }
  const rows = result.sessions;
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const pagerParams = { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined, range: sp.range, branchId: sp.branchId, status: sp.status };
  const th = "font-plex-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--oc-muted3)] font-medium px-4 py-3";

  return (
    <div className="p-4 sm:p-6 max-w-full flex-1 flex flex-col min-h-0 w-full">
      {header}

      <section aria-labelledby="registers-heading" className="mb-8">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 id="registers-heading" className="text-sm font-semibold text-[var(--oc-ink)]">
            {hideBranches ? "Одоогийн касс" : "Салбаруудын касс"}
          </h2>
          {!hideBranches && branches.length > 1 ? (
            <span className="text-xs text-[var(--oc-muted3)]">
              {branches.length} салбараас {openCount} нь нээлттэй
            </span>
          ) : null}
        </div>
        <div className={`grid grid-cols-1 gap-3 ${branches.length > 1 ? "xl:grid-cols-2" : ""}`}>
          {branches.map((b, i) => (
            <RegisterCard
              key={b.id}
              branch={b}
              session={currents[i]}
              previous={lastClosed.get(b.id) ?? null}
              hideBranches={hideBranches}
              required={required}
              nowMs={now}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="history-heading" className="flex-1 min-h-0 flex flex-col">
        <h2 id="history-heading" className="mb-3 text-sm font-semibold text-[var(--oc-ink)]">
          Ээлжийн түүх
        </h2>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <CashRangeFilter />
          {scopeBranchId || hideBranches ? null : (
            <FilterSelect paramName="branchId" placeholder="Бүх салбар" options={branches.map((b) => ({ value: b.id, label: b.name }))} />
          )}
          <FilterSelect
            paramName="status"
            placeholder="Бүх төлөв"
            options={[
              { value: "OPEN", label: "Нээлттэй" },
              { value: "CLOSED", label: "Хаагдсан" },
            ]}
          />
          <ResetFilters paramNames={["dateFrom", "dateTo", "range", "branchId", "status"]} />
        </div>

        <PeriodSummary summary={summary} />

        {rows.length === 0 ? (
          <>
            <EmptyState title="Ээлж олдсонгүй" description="Шүүлтүүрээ өөрчилж үзнэ үү." />
            {/* ?page beyond the last page: keep the pager so the user can navigate back. */}
            {result.total > 0 ? <Pagination page={pageNum} totalPages={totalPages} total={result.total} params={pagerParams} /> : null}
          </>
        ) : (
          <div className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] overflow-hidden flex-1 min-h-0 flex flex-col">
            <div className="px-5 py-3 border-b border-[var(--oc-line)] font-plex-mono text-xs text-[var(--oc-muted3)]">
              Нийт {result.total.toLocaleString("mn-MN")} ээлж · {pageNum}/{totalPages} хуудас
            </div>

            {/* Гар утас: карт жагсаалт */}
            <ul className="md:hidden divide-y divide-[var(--oc-line)]">
              {rows.map((r) => {
                const closed = r.status === "CLOSED";
                return (
                  <li key={r.id}>
                    <Link href={`/dashboard/cash/sessions/${r.id}`} className="flex flex-col gap-1.5 px-4 py-3 hover:bg-white/[0.02]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-plex-mono text-xs text-[var(--oc-muted2)]">
                          {fmtDateTime(r.openedAt)}
                          {r.closedAt ? ` → ${closedLabel(r.openedAt, r.closedAt)}` : ""}
                        </span>
                        {closed ? <DiffBadge difference={r.difference} /> : <Chip tone="ok">Нээлттэй</Chip>}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-[var(--oc-ink2)] truncate">
                          {hideBranches ? "" : `${r.branch.name} · `}
                          {r.openedBy?.name ?? "—"}
                        </span>
                        <span className="tabular-nums text-[var(--oc-ink)]">{formatTugrik(totalIncome(r))}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>

            {/* Дэлгэц: хүснэгт */}
            <div className="hidden md:block overflow-auto flex-1 min-h-0">
              <table className="w-full min-w-[980px]">
                <thead>
                  <tr className="border-b border-[var(--oc-line)]">
                    <th className={`${th} text-left`}>Ээлж</th>
                    {hideBranches ? null : <th className={`${th} text-left`}>Салбар</th>}
                    <th className={`${th} text-left`}>Ажилтан</th>
                    <th className={`${th} text-right`}>Эхний</th>
                    <th className={`${th} text-right`}>Нийт орлого</th>
                    <th className={`${th} text-right`}>Хүлээгдэх</th>
                    <th className={`${th} text-right`}>Тоолсон</th>
                    <th className={`${th} text-right`}>Зөрүү</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--oc-line)]">
                  {rows.map((r) => {
                    const closed = r.status === "CLOSED";
                    return (
                      <tr key={r.id} className="group hover:bg-white/[0.02] transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Link href={`/dashboard/cash/sessions/${r.id}`} className="flex flex-col">
                            <span className="font-plex-mono text-xs text-[var(--oc-ink2)] group-hover:text-[var(--oc-accent)]">
                              {fmtDateTime(r.openedAt)}
                              {r.closedAt ? ` → ${closedLabel(r.openedAt, r.closedAt)}` : ""}
                            </span>
                            <span className="text-xs text-[var(--oc-muted3)]">
                              {closed && r.closedAt ? durationText(r.openedAt, new Date(r.closedAt).getTime()) : `Нээлттэй · ${durationText(r.openedAt, now)}`}
                            </span>
                          </Link>
                        </td>
                        {hideBranches ? null : <td className="px-4 py-3 text-sm text-[var(--oc-ink2)]">{r.branch.name}</td>}
                        <td className="px-4 py-3 text-sm text-[var(--oc-ink2)]">
                          {r.openedBy?.name ?? "—"}
                          {closed && r.closedBy && r.closedBy.id !== r.openedBy?.id ? (
                            <div className="text-xs text-[var(--oc-muted3)]">хаасан: {r.closedBy.name}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right text-sm tabular-nums text-[var(--oc-muted2)] whitespace-nowrap">{formatTugrik(r.openingCash)}</td>
                        <td className="px-4 py-3 text-right text-sm tabular-nums text-[var(--oc-ink)] whitespace-nowrap">{formatTugrik(totalIncome(r))}</td>
                        <td className="px-4 py-3 text-right text-sm tabular-nums text-[var(--oc-ink)] whitespace-nowrap">{formatTugrik(r.expectedCash)}</td>
                        <td className="px-4 py-3 text-right text-sm tabular-nums text-[var(--oc-ink)] whitespace-nowrap">{closed ? formatTugrik(r.countedCash) : "—"}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">{closed ? <DiffBadge difference={r.difference} compact /> : <Chip tone="ok">Нээлттэй</Chip>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={pageNum} totalPages={totalPages} total={result.total} params={pagerParams} />
          </div>
        )}
      </section>
    </div>
  );
}
