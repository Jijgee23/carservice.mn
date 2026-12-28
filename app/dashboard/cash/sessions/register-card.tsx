import Link from "next/link";
import { Chip } from "@/app/_components/landing-ops-ui";
import type { LastClosedSession, SerializedCashSession } from "@/lib/cash/session";
import { formatTugrik } from "@/lib/orders";
import { methodRowLabel, sessionTotals, withCashRow } from "./method-breakdown";
import { CloseSessionButton, OpenSessionButton } from "./session-dialogs";
import { DiffBadge, durationText, fmtWhen, hoursBetween, LONG_OPEN_HOURS } from "./session-format";

/**
 * Салбарын касс — одоогийн төлөв нэг харцаар:
 *  · Нээлттэй: «касст байх ёстой бэлэн» гол тоо, түүний тэгшитгэл, нээлттэй байсан хугацаа, аргын нийлбэр, хаах үйлдэл.
 *  · Хаалттай: сүүлд хэн, хэзээ, ямар зөрүүтэй хаасан; касст үлдээсэн бэлэн; нээх үйлдэл (эхний үлдэгдэл урьдчилан бөглөгдөнө).
 */
export function RegisterCard({
  branch,
  session: s,
  previous,
  hideBranches,
  required,
  nowMs,
}: {
  branch: { id: string; name: string };
  session: SerializedCashSession | null;
  previous: LastClosedSession | null;
  hideBranches: boolean;
  /** Tenant.requireCashSession: хаалттай үед төлбөр бүртгэгдэхгүй гэдгийг сануулна. */
  required: boolean;
  nowMs: number;
}) {
  const title = hideBranches ? "Касс" : branch.name;

  if (!s) {
    return (
      <article className="rounded-[12px] border border-dashed border-[var(--oc-line2)] bg-[var(--oc-panel)] p-4 sm:p-5 flex flex-col gap-3" aria-label={`${title} · хаалттай`}>
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-[var(--oc-ink)] truncate">{title}</span>
            <Chip tone="neutral">Хаалттай</Chip>
          </div>
          <OpenSessionButton branchId={branch.id} branchName={hideBranches ? null : branch.name} previous={previous} />
        </header>
        {previous?.closedAt ? (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-[var(--oc-muted3)]">Сүүлд хаасан</dt>
              <dd className="text-[var(--oc-ink2)]">
                {fmtWhen(previous.closedAt, nowMs)}
                {previous.closedBy?.name ? <span className="text-[var(--oc-muted3)]"> · {previous.closedBy.name}</span> : null}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--oc-muted3)]">Касст үлдээсэн</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums font-semibold text-[var(--oc-ink)]">{formatTugrik(previous.countedCash ?? "0")}</span>
                <DiffBadge difference={previous.difference} />
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-[var(--oc-muted3)]">Одоогоор ээлж нээгдэж байгаагүй. Эхний ээлжээ нээж, кассанд байгаа бэлэн мөнгийг оруулна уу.</p>
        )}
        {required ? (
          <p className="text-xs text-[var(--oc-warn)]">Касс нээгдээгүй үед энэ салбарт төлбөр, кассын бичлэг бүртгэх боломжгүй.</p>
        ) : null}
        {previous ? (
          <Link href={`/dashboard/cash/sessions/${previous.id}`} className="self-start text-xs text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)]">
            Өмнөх ээлжийг харах →
          </Link>
        ) : null}
      </article>
    );
  }

  const totals = sessionTotals(s);
  const openHours = hoursBetween(s.openedAt, nowMs);
  const longOpen = openHours >= LONG_OPEN_HOURS;
  // Бэлнээс бусад аргууд: цэвэр дүнгээр, зөвхөн хөдөлгөөнтэй нь.
  const methods = withCashRow(s).filter((r) => r.count > 0 || r.method === "CASH");

  return (
    <article
      className={`rounded-[12px] border bg-[var(--oc-panel)] p-4 sm:p-5 flex flex-col gap-4 ${longOpen ? "border-[var(--oc-warn)]/50" : "border-[var(--oc-ok)]/35"}`}
      aria-label={`${title} · нээлттэй`}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--oc-ink)] truncate">{title}</span>
            <Chip tone="ok">
              <span aria-hidden className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
              Нээлттэй
            </Chip>
            <Chip tone={longOpen ? "warn" : "neutral"}>{durationText(s.openedAt, nowMs)}</Chip>
          </div>
          <p className="mt-1 text-xs text-[var(--oc-muted3)]">
            {s.openedBy?.name ?? "—"} нээсэн · {fmtWhen(s.openedAt, nowMs)}
            {s.note ? ` · ${s.note}` : ""}
          </p>
        </div>
        <CloseSessionButton sessionId={s.id} />
      </header>

      {longOpen ? (
        <p role="status" className="rounded-lg bg-[var(--oc-warn)]/10 px-3 py-2 text-xs text-[var(--oc-warn)]">
          Ээлж {LONG_OPEN_HOURS}+ цаг нээлттэй байна. Өдрийн төгсгөлд кассаа тоолж хааснаар зөрүүг цаг тухайд нь илрүүлнэ.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="rounded-lg bg-[var(--oc-panel2)] px-4 py-3">
          <div className="text-xs text-[var(--oc-muted3)]">Касст байх ёстой бэлэн</div>
          <div className="font-plex-mono text-[28px] leading-tight font-semibold tabular-nums text-[var(--oc-ink)]">{formatTugrik(s.expectedCash)}</div>
          <dl className="mt-2 flex flex-col gap-0.5 text-xs">
            <div className="flex justify-between text-[var(--oc-muted2)]">
              <dt>Эхний үлдэгдэл</dt>
              <dd className="tabular-nums">{formatTugrik(s.openingCash)}</dd>
            </div>
            <div className="flex justify-between text-[var(--oc-muted2)]">
              <dt>+ Бэлэн орлого</dt>
              <dd className="tabular-nums">{formatTugrik(s.cashIn)}</dd>
            </div>
            <div className="flex justify-between text-[var(--oc-muted2)]">
              <dt>− Бэлэн зарлага</dt>
              <dd className="tabular-nums">{formatTugrik(s.cashOut)}</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between text-xs text-[var(--oc-muted3)]">
            <span>Ээлжийн гүйлгээ (цэвэр)</span>
            <span>{totals.count} бичлэг</span>
          </div>
          <ul className="flex flex-col divide-y divide-[var(--oc-line)] text-sm">
            {methods.map((r) => (
              <li key={`${r.method}:${r.bank ?? ""}`} className="flex items-center justify-between gap-2 py-1.5">
                <span className="truncate text-[var(--oc-ink2)]">{methodRowLabel(r)}</span>
                <span className="tabular-nums text-[var(--oc-ink)]">{formatTugrik(r.net)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto flex items-center justify-between border-t border-[var(--oc-line)] pt-2 text-sm">
            <span className="text-[var(--oc-muted3)]">Нийт орлого / зарлага</span>
            <span className="tabular-nums">
              <span className="text-[var(--oc-ink)]">{formatTugrik(totals.income)}</span>
              <span className="text-[var(--oc-muted3)]"> / {formatTugrik(totals.expense)}</span>
            </span>
          </div>
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href={`/dashboard/cash/sessions/${s.id}`} className="text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)] transition-colors">
          Бичлэгүүд, дэлгэрэнгүй →
        </Link>
        <Link href={`/dashboard/cash/sessions/${s.id}/print`} className="text-xs text-[var(--oc-muted3)] hover:text-[var(--oc-ink)]">
          Тайлан хэвлэх
        </Link>
      </footer>
    </article>
  );
}
