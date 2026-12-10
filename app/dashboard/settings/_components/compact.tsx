"use client";

// Тохиргооны хуудсуудын нягт (compact) нийтлэг хэсгүүд: жижиг гарчигтай карт,
// нэг мөрийн switch (controlled ба form-ын uncontrolled), сегмент сонголт.
// Input/label/товчны жижиг хэмжээ нь `.settings-compact` scope-оос (globals.css).

import type React from "react";

/** Нягт картын хэсэг: жижиг гарчиг + нэг мөр тайлбар. */
export function Section({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)]">
      <header className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5 border-b border-[var(--oc-line2)]">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--oc-ink)]">{title}</h2>
          {description ? <p className="text-xs text-[var(--oc-muted3)] mt-0.5">{description}</p> : null}
        </div>
        {aside}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** Нэг мөрт switch: шошго зүүн талд, switch баруун талд (жагсаалтад хуваагчтай). */
export function SwitchRow({
  checked,
  onChange,
  title,
  description,
  error,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  description?: string;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <div className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className={`text-sm text-[var(--oc-ink2)] ${disabled ? "opacity-50" : ""}`}>{title}</div>
          {description ? <div className="text-xs text-[var(--oc-muted3)] mt-0.5">{description}</div> : null}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            checked
              ? "border-[var(--oc-accent)] bg-[var(--oc-accent)]"
              : "border-[var(--oc-line2)] bg-[var(--oc-panel2)] hover:border-[var(--oc-accent-hi)]"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : "translate-x-0"}`}
            style={{ height: 18, width: 18 }}
          />
        </button>
      </div>
      {error ? <p className="mt-1 text-xs text-red-400 light:text-red-600">{error}</p> : null}
    </div>
  );
}

/** Цөөн сонголттой нэг мөрийн сегмент (radiogroup). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex w-full rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel2)] p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              active
                ? "bg-[var(--oc-panel)] text-[var(--oc-ink)] shadow-sm ring-1 ring-[var(--oc-accent)]/40"
                : "text-[var(--oc-muted3)] hover:text-[var(--oc-ink)]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Server action form-д (uncontrolled) нэрлэсэн checkbox-той нэг мөрийн switch —
 * `ToggleChip`-ийн нягт хувилбар: шошго + тайлбар зүүн, switch баруун.
 */
export function SwitchField({
  name,
  defaultChecked,
  title,
  description,
  disabled = false,
}: {
  name: string;
  defaultChecked?: boolean;
  title: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`flex items-center gap-3 py-2.5 first:pt-0 last:pb-0 ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-[var(--oc-ink2)]">{title}</span>
        {description ? <span className="block text-xs text-[var(--oc-muted3)] mt-0.5">{description}</span> : null}
      </span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} disabled={disabled} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="relative h-6 w-11 shrink-0 rounded-full border border-[var(--oc-line2)] bg-[var(--oc-panel2)] transition-colors peer-checked:border-[var(--oc-accent)] peer-checked:bg-[var(--oc-accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--oc-accent)]/40 after:absolute after:left-0.5 after:top-0.5 after:h-[18px] after:w-[18px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}

/** Хуудасны толгой: жижиг гарчиг + нэг мөр тайлбар (тохиргооны дэд хуудсуудад). */
export function SettingsHeader({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-[var(--oc-ink)]">{title}</h1>
        {description ? <p className="mt-0.5 text-sm text-[var(--oc-muted3)]">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}
