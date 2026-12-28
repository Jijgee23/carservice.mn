import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BtnLink, Chip } from "@/app/_components/landing-ops-ui";
import { requireUser } from "@/lib/auth";
import { getBranchVisibility } from "@/lib/branch-visibility";
import { getEnabledModules } from "@/lib/plan-modules-server";
import { hasPermission } from "@/lib/auth/roles";
import { CashError } from "@/lib/cash/rules";
import { getSessionDetail } from "@/lib/cash/session";
import { formatTugrik } from "@/lib/orders";
import { SessionMethodBreakdown, sessionTotals } from "../method-breakdown";
import { CloseSessionButton } from "../session-dialogs";
import { DiffBadge, diffText, diffTone, durationText, fmtDateTime } from "../session-format";
import { EntriesTable, SessionEntries } from "./session-entries";

export const metadata = {
  title: "Кассын ээлжийн дэлгэрэнгүй",
};

function nowMs(): number {
  return Date.now();
}

export default async function CashSessionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const financeInPlan = (await getEnabledModules(user.tenant.plan)).has("enable_finance");
  if (!hasPermission(user, "cash.manage")) redirect("/dashboard");
  // Энгийн багц (ганц салбар): гарчигт салбарын нэрийг харуулахгүй.
  const { hideBranches } = await getBranchVisibility(user);
  const { id } = await params;

  let detail;
  try {
    detail = await getSessionDetail({ actor: user, sessionId: id });
  } catch (error) {
    if (error instanceof CashError && error.status === 404) notFound();
    throw error;
  }

  const { session: s, entries, postCloseVoids, truncated } = detail;
  const closed = s.status === "CLOSED";
  const totals = sessionTotals(s);
  const endMs = s.closedAt ? new Date(s.closedAt).getTime() : nowMs();

  const stat = (label: string, value: string, cls = "text-[var(--oc-ink)]") => (
    <div className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 py-3 min-w-0">
      <div className="text-xs text-[var(--oc-muted3)]">{label}</div>
      <div className={`text-lg font-semibold tabular-nums truncate ${cls}`}>{value}</div>
    </div>
  );
  const eqCell = (label: string, value: string, op?: string, strong = false) => (
    <div className="flex items-center gap-3">
      {op ? (
        <span aria-hidden className="text-lg text-[var(--oc-muted3)]">
          {op}
        </span>
      ) : null}
      <div>
        <div className="text-xs text-[var(--oc-muted3)]">{label}</div>
        <div className={`tabular-nums ${strong ? "text-xl font-semibold text-[var(--oc-ink)]" : "text-base text-[var(--oc-ink2)]"}`}>{value}</div>
      </div>
    </div>
  );

  return (
    <div className="p-4 sm:p-6 max-w-5xl w-full flex flex-col gap-6">
      <div>
        <Link href="/dashboard/cash/sessions" className="text-sm text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)]">
          ← Кассын ээлж
        </Link>
        <div className="mt-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-[var(--oc-ink)] flex flex-wrap items-center gap-2">
              {hideBranches ? "Кассын ээлж" : `Кассын ээлж · ${s.branch.name}`}
              {closed ? <Chip tone="neutral">Хаагдсан</Chip> : <Chip tone="ok">Нээлттэй</Chip>}
            </h1>
            {/* Цагийн хэлхээс: нээсэн → хаасан, үргэлжилсэн хугацаа. */}
            <ol className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--oc-muted3)]">
              <li>
                <span className="text-[var(--oc-ink2)]">{s.openedBy?.name ?? "—"}</span> нээсэн · {fmtDateTime(s.openedAt)}
              </li>
              <li aria-hidden>→</li>
              <li>
                {closed ? (
                  <>
                    <span className="text-[var(--oc-ink2)]">{s.closedBy?.name ?? "—"}</span> хаасан · {s.closedAt ? fmtDateTime(s.closedAt) : ""}
                  </>
                ) : (
                  <span className="text-[var(--oc-ok)]">одоо нээлттэй</span>
                )}
              </li>
              <li>
                <Chip tone="neutral">{durationText(s.openedAt, endMs)}</Chip>
              </li>
            </ol>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <BtnLink href={`/dashboard/cash/sessions/${s.id}/print`} variant="ghost" size="md">
              {closed ? "Хүлээлцэх акт" : "Тайлан хэвлэх"}
            </BtnLink>
            {!closed ? <CloseSessionButton sessionId={s.id} /> : null}
          </div>
        </div>
      </div>

      {/* Бэлэн мөнгөний тулгалт: эхний + орлого − зарлага = хүлээгдэх; хаагдсан бол тоолсон, зөрүү. */}
      <section aria-labelledby="recon-heading" className="rounded-[12px] border border-[var(--oc-line)] bg-[var(--oc-panel)] p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="recon-heading" className="font-semibold text-[var(--oc-ink)]">
            Бэлэн мөнгөний тулгалт
          </h2>
          {closed ? <DiffBadge difference={s.difference} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {eqCell("Эхний үлдэгдэл", formatTugrik(s.openingCash))}
          {eqCell(closed ? "Бэлэн орлого (одоогийн)" : "Бэлэн орлого", formatTugrik(s.cashIn), "+")}
          {eqCell(closed ? "Бэлэн зарлага (одоогийн)" : "Бэлэн зарлага", formatTugrik(s.cashOut), "−")}
          {eqCell(closed ? "Хүлээгдэх (хаахад)" : "Касст байх ёстой", formatTugrik(s.expectedCash), "=", true)}
        </div>
        {closed ? (
          <div className="grid grid-cols-2 gap-3 border-t border-[var(--oc-line)] pt-4">
            <div>
              <div className="text-xs text-[var(--oc-muted3)]">Тоолсон</div>
              <div className="text-xl font-semibold tabular-nums text-[var(--oc-ink)]">{formatTugrik(s.countedCash)}</div>
            </div>
            <div>
              <div className="text-xs text-[var(--oc-muted3)]">Зөрүү</div>
              <div className={`text-xl font-semibold tabular-nums ${diffTone(s.difference)}`}>{diffText(s.difference)}</div>
            </div>
          </div>
        ) : null}
        {closed ? (
          <p className="text-xs text-[var(--oc-muted3)]">
            Хүлээгдэх, тоолсон дүн болон зөрүү нь хаах үеийн тогтсон утга. Орлого, зарлагын нийлбэр хүчингүй болсныг хассан одоогийн байдлаар.
          </p>
        ) : null}
        {s.note ? (
          <div className="rounded-lg bg-[var(--oc-panel2)] px-4 py-3">
            <div className="text-xs text-[var(--oc-muted3)] mb-0.5">Тайлбар</div>
            <p className="text-sm text-[var(--oc-ink2)] whitespace-pre-line">{s.note}</p>
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {stat("Нийт орлого", formatTugrik(totals.income))}
        {stat("Нийт зарлага", formatTugrik(totals.expense))}
        {stat("Цэвэр", formatTugrik(totals.net))}
        {stat("Бичлэг", String(totals.count))}
      </div>

      <SessionMethodBreakdown session={s} />

      {closed && postCloseVoids.count > 0 ? (
        <section className="rounded-[10px] border border-[var(--oc-warn)]/40 bg-[var(--oc-panel)] overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--oc-line)]">
            <h2 className="font-semibold text-[var(--oc-ink)]">Хаасны дараа хүчингүй болсон ({postCloseVoids.count})</h2>
            <p className="text-xs text-[var(--oc-muted3)] mt-1">
              Орлого {formatTugrik(postCloseVoids.incomeAmount)} · Зарлага {formatTugrik(postCloseVoids.expenseAmount)} · Цэвэр{" "}
              {formatTugrik(postCloseVoids.netAmount)}. Хаасан ээлжийн хүлээгдэх дүнд өөрчлөлт орохгүй.
            </p>
          </div>
          <EntriesTable entries={postCloseVoids.entries} showVoid />
          {truncated.postCloseVoids ? (
            <p className="px-5 py-3 text-xs text-[var(--oc-muted3)]">Сүүлийн {truncated.cap} цуцалсан бичлэгийг харуулав; дээрх нийлбэр бүх бичлэгийг хамарна.</p>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--oc-line)] font-semibold text-[var(--oc-ink)]">Бичлэгүүд ({entries.length})</div>
        {entries.length === 0 ? (
          <p className="px-5 py-4 text-sm text-[var(--oc-muted3)]">
            Энэ ээлжид бичлэг алга.{closed ? "" : " Ээлж нээлттэй үед бүртгэсэн төлбөр, кассын орлого, зарлага энд харагдана."}
          </p>
        ) : (
          <SessionEntries entries={entries} />
        )}
        {truncated.entries ? (
          <p className="px-5 py-3 text-xs text-[var(--oc-muted3)] border-t border-[var(--oc-line)]">
            Сүүлийн {truncated.cap} бичлэгийг харуулав ({totals.count} бичлэгээс); дээрх нийлбэр бүх бичлэгийг хамарна.{" "}
            {financeInPlan ? (
              <>
                Бүрэн жагсаалтыг{" "}
                <Link href="/dashboard/cash/transactions" className="text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)]">
                  орлого, зарлагын жагсаалт
                </Link>{" "}
                дээрээс шүүж үзнэ үү.
              </>
            ) : null}
          </p>
        ) : null}
      </section>
    </div>
  );
}
