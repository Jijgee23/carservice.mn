"use client";

import type { ReactNode } from "react";

// Шинэ засварын хуудасны (order-form.tsx, create горим) талбаруудын жижиг,
// төлөвгүй харагдацын хэсгүүд. Засах горимд ашиглагдахгүй.

/** Талбарын шошго: зүүнд нэр (+ заавал *), баруунд бүдэг тайлбар. */
export function NewFieldLabel({
  id,
  htmlFor,
  label,
  required,
  aside,
}: {
  id?: string;
  htmlFor?: string;
  label: string;
  required?: boolean;
  aside?: ReactNode;
}) {
  const text = (
    <>
      {label}
      {required ? (
        <span className="text-[var(--oc-accent-text)]" aria-hidden>
          {" "}
          *
        </span>
      ) : null}
    </>
  );
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 whitespace-nowrap">
      {htmlFor ? (
        <label id={id} htmlFor={htmlFor} className="text-[13px] font-semibold text-[var(--oc-ink)]">
          {text}
        </label>
      ) : (
        <span id={id} className="text-[13px] font-semibold text-[var(--oc-ink)]">
          {text}
        </span>
      )}
      {aside ? <span className="min-w-0 truncate text-xs text-[var(--oc-muted3)]">{aside}</span> : null}
    </div>
  );
}

/** Талбарын доорх алдаа эсвэл тайлбар (Field-ийнхтэй ижил дараалал: алдаа давамгайлна). */
export function NewFieldNote({ error, hint, mono }: { error?: string | null; hint?: ReactNode; mono?: boolean }) {
  if (error) return <p className="text-xs text-red-400 light:text-red-600">{error}</p>;
  if (!hint) return null;
  return <p className={`text-xs text-[var(--oc-muted3)] ${mono ? "font-plex-mono" : ""}`}>{hint}</p>;
}

/** 32px өндөр pill товч. Сонгогдсон = дүүрэн ink. */
export function ChoiceChip({
  selected,
  onClick,
  children,
  ariaLabel,
  mono,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  ariaLabel?: string;
  mono?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--oc-panel)] ${
        mono ? "font-plex-mono" : ""
      } ${
        selected
          ? "border-[var(--oc-ink)] bg-[var(--oc-ink)] text-[var(--oc-panel)]"
          : "border-[var(--oc-line)] bg-[var(--oc-panel)] text-[var(--oc-ink)] hover:border-[var(--oc-muted4)]"
      }`}
    >
      {children}
    </button>
  );
}

/** Мастерын карт — 32px initials avatar + нэр + (байвал) жижиг төлөвийн мөр. */
export function TechCard({
  name,
  initials,
  status,
  selected,
  onClick,
}: {
  name: string;
  initials: string;
  status?: string | null;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`flex min-w-0 items-center gap-2.5 rounded-xl text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--oc-panel)] ${
        selected
          ? "border-2 border-[var(--oc-ink)] bg-[var(--oc-panel)] px-[11px] py-[9px]"
          : "border border-[var(--oc-line)] bg-[var(--oc-panel)] px-3 py-2.5 hover:border-[var(--oc-muted4)]"
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
          selected
            ? "bg-[var(--oc-ink)] text-[var(--oc-panel)]"
            : "bg-[var(--oc-panel2)] text-[var(--oc-ink)]"
        }`}
      >
        {initials}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold text-[var(--oc-ink)]">{name}</span>
        {status ? <span className="truncate text-xs text-[var(--oc-muted3)]">{status}</span> : null}
      </span>
    </button>
  );
}

/** Сонгосон машин/үйлчлүүлэгчийн мэдээллийн карт (soft bg; өргөнийг эцэг нь — flex 1 1 260px). */
export function InfoCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-9 min-w-0 items-center gap-2 rounded-[10px] bg-[var(--oc-panel2)] px-2.5">
      {children}
    </div>
  );
}

const svg = {
  "aria-hidden": true,
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
};

export function CarIcon({ size = 20 }: { size?: number }) {
  return (
    <svg {...svg} width={size} height={size} strokeWidth={1.75}>
      <path d="M5 17h14M3 17v-4l2-5a2 2 0 0 1 1.9-1.4h10.2A2 2 0 0 1 19 8l2 5v4" />
      <path d="M3 13h18" />
      <circle cx="7" cy="17" r="2" />
      <circle cx="17" cy="17" r="2" />
    </svg>
  );
}

export function PersonIcon({ size = 18 }: { size?: number }) {
  return (
    <svg {...svg} width={size} height={size} strokeWidth={1.75}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

export function BuildingIcon({ size = 18 }: { size?: number }) {
  return (
    <svg {...svg} width={size} height={size} strokeWidth={1.75}>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3" />
    </svg>
  );
}

/**
 * Талбарын ард зогсох «+ нэмэх» icon товч — толгойн мэдэгдэл / theme товчтой ижил
 * загвар (дөрвөлжин, хүрээтэй, бүдэг icon), input-тэй ижил 36px өндөр.
 */
export function AddIconButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--oc-line2)] bg-[var(--oc-panel)] text-[var(--oc-muted)] transition-colors hover:bg-[var(--oc-panel2)] hover:text-[var(--oc-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </button>
  );
}
