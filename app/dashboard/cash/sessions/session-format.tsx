import { Chip } from "@/app/_components/landing-ops-ui";
import { formatTugrik } from "@/lib/orders";

/**
 * Кассын ээжийн дэлгэцүүдийн нийтлэг формат (жагсаалт, карт, дэлгэрэнгүй, хаах цонх, хүлээлцэх акт).
 * Server болон client component-оос хоёулаас нь import хийгдэнэ — hook/state агуулахгүй.
 */

const TZ = "Asia/Ulaanbaatar";

/** Ээлж ийм удаан нээлттэй байвал «хаах цаг болсон» гэж сануулна (ердийн ээлж ≤ 1 өдөр). */
export const LONG_OPEN_HOURS = 16;

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("mn-MN", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
}

export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("mn-MN", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
}

/** Өнөөдөр бол зөвхөн цаг, бусад үед огноо + цаг. */
export function fmtWhen(iso: string, nowMs: number): string {
  const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: TZ });
  return day(new Date(iso).getTime()) === day(nowMs) ? `Өнөөдөр ${fmtTime(iso)}` : fmtDateTime(iso);
}

/** "3 ц 05 мин", "2 өдөр 4 ц", "12 мин". */
export function durationText(fromIso: string, toMs: number): string {
  const mins = Math.max(0, Math.floor((toMs - new Date(fromIso).getTime()) / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d} өдөр ${h} ц`;
  if (h > 0) return `${h} ц ${String(m).padStart(2, "0")} мин`;
  return `${m} мин`;
}

export function hoursBetween(fromIso: string, toMs: number): number {
  return (toMs - new Date(fromIso).getTime()) / 3_600_000;
}

export function diffText(difference: string | null | undefined): string {
  if (difference == null) return "—";
  return `${Number(difference) > 0 ? "+" : ""}${formatTugrik(difference)}`;
}

export function diffTone(difference: string | null | undefined): string {
  const n = Number(difference ?? 0);
  if (!Number.isFinite(n) || n === 0) return "text-[var(--oc-ink)]";
  return n > 0 ? "text-[var(--oc-warn)]" : "text-red-400 light:text-red-600";
}

/** Тоолсон − хүлээгдэх зөрүүний тэмдэг: тэнцсэн (ногоон), дутуу (улаан), илүү (шар — илүү ч гэсэн тайлбар шаардлагатай). */
export function DiffBadge({ difference, compact = false }: { difference: string | null | undefined; compact?: boolean }) {
  if (difference == null) return <span className="text-[var(--oc-muted3)]">—</span>;
  const n = Number(difference);
  if (!Number.isFinite(n) || n === 0) return <Chip tone="ok">{compact ? "0₮" : "Тэнцсэн"}</Chip>;
  return n < 0 ? (
    <Chip tone="danger">
      {compact ? "" : "Дутуу "}
      {diffText(difference)}
    </Chip>
  ) : (
    <Chip tone="warn">
      {compact ? "" : "Илүү "}
      {diffText(difference)}
    </Chip>
  );
}
