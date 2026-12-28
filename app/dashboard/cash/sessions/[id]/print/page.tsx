import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/auth/roles";
import { CashError } from "@/lib/cash/rules";
import { getSessionDetail } from "@/lib/cash/session";
import { formatTugrik } from "@/lib/orders";
import { methodRowLabel, sessionTotals, withCashRow } from "../../method-breakdown";
import { diffText, durationText, fmtDateTime } from "../../session-format";
import { PrintSessionButton } from "./print-actions";

export const metadata = {
  title: "Кассын ээлжийн тайлан хэвлэх",
};

function nowMs(): number {
  return Date.now();
}

/**
 * Кассын ээлж хүлээлцэх акт (A4): тулгалт, аргын задаргаа, тайлбар, гарын үсгийн мөр. Хаагдаагүй ээлжид «X-тайлан» (завсрын).
 * getSessionDetail нь cash.manage + салбарын хүрээг шалгана (хүрээнээс гадуур 404).
 */
export default async function CashSessionPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!hasPermission(user, "cash.manage")) redirect("/dashboard");
  const { id } = await params;
  let detail;
  try {
    detail = await getSessionDetail({ actor: user, sessionId: id });
  } catch (error) {
    if (error instanceof CashError && error.status === 404) notFound();
    throw error;
  }
  const { session: s } = detail;
  const closed = s.status === "CLOSED";
  const totals = sessionTotals(s);
  const printedAt = nowMs();
  const endMs = s.closedAt ? new Date(s.closedAt).getTime() : printedAt;
  const rows = withCashRow(s);

  const td = "border border-[var(--oc-line)] px-2 py-1.5";
  const kv = (label: string, value: string, strong = false) => (
    <tr>
      <td className={`${td} w-1/2`}>{label}</td>
      <td className={`${td} text-right tabular-nums ${strong ? "font-semibold" : ""}`}>{value}</td>
    </tr>
  );

  return (
    <div className="p-4 sm:p-6 max-w-full flex-1 flex flex-col min-h-0 w-full">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-4">
        <Link href={`/dashboard/cash/sessions/${s.id}`} className="text-sm text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)]">
          ← Ээлжийн дэлгэрэнгүй
        </Link>
        <PrintSessionButton />
      </div>

      <article id="print-root" className="mx-auto w-full max-w-[210mm] rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] p-6 sm:p-8 text-sm text-[var(--oc-ink)]">
        <header className="flex items-start justify-between gap-4 border-b border-[var(--oc-line)] pb-3 mb-4">
          <div>
            <div className="text-xs text-[var(--oc-muted3)]">{user.tenant.name}</div>
            <h1 className="text-lg font-semibold">{closed ? "Кассын ээлж хүлээлцэх акт" : "Кассын ээлжийн завсрын тайлан"}</h1>
            <div className="text-xs text-[var(--oc-muted3)]">Салбар: {s.branch.name}</div>
          </div>
          <div className="text-right text-xs text-[var(--oc-muted3)]">
            <div>Хэвлэсэн: {fmtDateTime(new Date(printedAt).toISOString())}</div>
            <div>Ээлж: {s.id.slice(-8).toUpperCase()}</div>
          </div>
        </header>

        <table className="w-full border-collapse mb-4">
          <tbody>
            {kv("Нээсэн", `${fmtDateTime(s.openedAt)} · ${s.openedBy?.name ?? "—"}`)}
            {kv("Хаасан", closed && s.closedAt ? `${fmtDateTime(s.closedAt)} · ${s.closedBy?.name ?? "—"}` : "Нээлттэй")}
            {kv("Үргэлжилсэн", durationText(s.openedAt, endMs))}
          </tbody>
        </table>

        <h2 className="font-semibold mb-1.5">Бэлэн мөнгө</h2>
        <table className="w-full border-collapse mb-4">
          <tbody>
            {kv("Эхний үлдэгдэл", formatTugrik(s.openingCash))}
            {kv("+ Бэлэн орлого", formatTugrik(s.cashIn))}
            {kv("− Бэлэн зарлага", formatTugrik(s.cashOut))}
            {kv(closed ? "Хүлээгдэх (хаахад)" : "Касст байх ёстой", formatTugrik(s.expectedCash), true)}
            {closed ? kv("Тоолсон", formatTugrik(s.countedCash), true) : null}
            {closed ? kv("Зөрүү", diffText(s.difference), true) : null}
          </tbody>
        </table>

        <h2 className="font-semibold mb-1.5">Төлбөрийн аргаар</h2>
        <table className="w-full border-collapse mb-4 text-xs">
          <thead>
            <tr>
              <th className={`${td} text-left`}>Арга</th>
              <th className={`${td} text-right`}>Орлого</th>
              <th className={`${td} text-right`}>Зарлага</th>
              <th className={`${td} text-right`}>Цэвэр</th>
              {closed ? <th className={`${td} text-right`}>Тоолсон</th> : null}
              {closed ? <th className={`${td} text-right`}>Зөрүү</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.method}:${r.bank ?? ""}`}>
                <td className={td}>{methodRowLabel(r)}</td>
                <td className={`${td} text-right tabular-nums`}>{formatTugrik(r.income)}</td>
                <td className={`${td} text-right tabular-nums`}>{formatTugrik(r.expense)}</td>
                <td className={`${td} text-right tabular-nums`}>{formatTugrik(r.net)}</td>
                {closed ? <td className={`${td} text-right tabular-nums`}>{r.counted == null ? "—" : formatTugrik(r.counted)}</td> : null}
                {closed ? <td className={`${td} text-right tabular-nums`}>{diffText(r.difference)}</td> : null}
              </tr>
            ))}
            <tr className="font-semibold">
              <td className={td}>Нийт ({totals.count} бичлэг)</td>
              <td className={`${td} text-right tabular-nums`}>{formatTugrik(totals.income)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatTugrik(totals.expense)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatTugrik(totals.net)}</td>
              {closed ? <td className={td} /> : null}
              {closed ? <td className={td} /> : null}
            </tr>
          </tbody>
        </table>

        {s.note ? (
          <div className="mb-4">
            <h2 className="font-semibold mb-1">Тайлбар</h2>
            <p className="whitespace-pre-line">{s.note}</p>
          </div>
        ) : null}

        <div className="mt-10 grid grid-cols-2 gap-10 text-xs">
          <div>
            <div className="border-b border-[var(--oc-ink)] h-8" />
            <div className="mt-1">Хүлээлгэн өгсөн: {s.closedBy?.name ?? s.openedBy?.name ?? ""}</div>
          </div>
          <div>
            <div className="border-b border-[var(--oc-ink)] h-8" />
            <div className="mt-1">Хүлээн авсан:</div>
          </div>
        </div>
      </article>
    </div>
  );
}
