import type { ReactNode } from "react";

/** Системийн палитр (--oc-*) дээрх төлөвийн өнгө. */
export type StatusTone = "neutral" | "info" | "warn" | "ok" | "danger";

/*
 * Өнгө нь зөвхөн цэг + бүдэг дэвсгэрт; текст нь --oc-ink2 (AA: dark #2c3e50 панель дээр өнгөт
 * 12px текст ~3.5–4:1 болж унадаг байсан). Tailwind class-ууд статик байх ёстой (JIT) тул бүтнээр нь бичнэ.
 */
const TONE: Record<StatusTone, { chip: string; dot: string }> = {
  neutral: {
    chip: "bg-[var(--oc-muted4)]/20 ring-[var(--oc-muted4)]/40",
    dot: "bg-[var(--oc-muted3)]",
  },
  info: {
    chip: "bg-[var(--oc-b6)]/14 ring-[var(--oc-b6)]/35",
    dot: "bg-[var(--oc-b6)]",
  },
  warn: {
    chip: "bg-[var(--oc-warn)]/14 ring-[var(--oc-warn)]/35",
    dot: "bg-[var(--oc-warn)]",
  },
  ok: {
    chip: "bg-[var(--oc-ok)]/14 ring-[var(--oc-ok)]/35",
    dot: "bg-[var(--oc-ok)]",
  },
  danger: {
    chip: "bg-[var(--oc-accent)]/12 ring-[var(--oc-accent)]/35",
    dot: "bg-[var(--oc-accent)]",
  },
};

/**
 * Төлөвийн чип: өнгөт цэг + бүдэг tint, саармаг текст. Товчноос ялгарахын тулд намхан (24px), сүүдэргүй.
 * `pulse` — үргэлжилж буй төлөв (жишээ нь «Хийгдэж байна»); reduced-motion үед хөдөлгөөнгүй.
 */
export function StatusChip({
  tone,
  pulse = false,
  className = "",
  children,
}: {
  tone: StatusTone;
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = TONE[tone];
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full pl-2 pr-2.5 text-xs font-medium text-[var(--oc-ink2)] ring-1 ring-inset ${t.chip} ${className}`}
    >
      <span aria-hidden="true" className="relative flex h-1.5 w-1.5">
        {pulse ? (
          <span className={`absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping ${t.dot}`} />
        ) : null}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${t.dot}`} />
      </span>
      {children}
    </span>
  );
}

/** Шинж чанарын тэмдэг (төлөв биш): хүрээтэй, саармаг, icon-той — жишээ нь «Дотоод», «Дараа төлбөрт». */
export function FlagChip({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--oc-line)] px-2.5 text-xs font-medium text-[var(--oc-muted)]">
      {icon ? (
        <span aria-hidden="true" className="flex text-[var(--oc-muted3)]">
          {icon}
        </span>
      ) : null}
      {children}
    </span>
  );
}
