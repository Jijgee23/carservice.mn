"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Маягтын доторх modal — native <dialog> (showModal → top layer). `Modal`
 * (portal) -оос ялгаатай нь DOM-ийн хувьд <form>-ийн дотор үлддэг тул доторх
 * талбарууд хаалттай байсан ч хамт илгээгдэнэ, төлөв нь хадгалагдана.
 */
export function FormDialog({
  open,
  onClose,
  title,
  description,
  children,
  widthClassName = "max-w-[640px]",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  widthClassName?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      // Backdrop дээр дарвал хаана (dialog өөрөө target болдог).
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      // Input дээр Enter дарахад гадна маягт (хуудас үүсгэх) илгээгдэхээс сэргийлнэ.
      onKeyDown={(e) => {
        const t = e.target as HTMLElement;
        if (e.key === "Enter" && t.tagName === "INPUT") e.preventDefault();
      }}
      className={`m-auto w-[min(94vw,100%)] ${widthClassName} max-h-[88vh] overflow-hidden rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)] p-0 text-[var(--oc-ink)] shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm`}
    >
      <div className="flex max-h-[88vh] flex-col">
        <div className="flex shrink-0 items-start gap-3 border-b border-[var(--oc-line2)] px-6 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-[17px] font-semibold text-[var(--oc-ink)]">{title}</h2>
            {description ? <p className="text-xs text-[var(--oc-muted3)]">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Хаах"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--oc-muted3)] transition-colors hover:bg-[var(--oc-panel2)] hover:text-[var(--oc-ink)]"
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        <div className="flex shrink-0 justify-end border-t border-[var(--oc-line2)] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-[10px] bg-[var(--oc-ink)] px-5 text-sm font-semibold text-[var(--oc-panel)] transition-opacity hover:opacity-90"
          >
            Болсон
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Modal нээх товч-карт: гарчиг, төлөв (бөглөсөн / заавал / алдаа), товч тайлбар. */
export function DialogTile({
  icon,
  title,
  hint,
  state,
  onClick,
  tour,
  compact = false,
}: {
  icon: ReactNode;
  title: string;
  hint: ReactNode;
  state: "empty" | "filled" | "required" | "error";
  onClick: () => void;
  tour?: string;
  /** true бол нэг мөрөнд зогсох жижиг (32px) товч: icon + гарчиг + төлөвийн цэг. */
  compact?: boolean;
}) {
  if (compact) {
    const dot =
      state === "filled"
        ? "bg-[var(--oc-ok)]"
        : state === "required"
          ? "bg-[var(--oc-warn)]"
          : state === "error"
            ? "bg-red-500"
            : null;
    const stateText =
      state === "filled" ? "бөглөсөн" : state === "required" ? "заавал" : state === "error" ? "шалгана уу" : "заавал биш";
    return (
      <button
        type="button"
        onClick={onClick}
        data-tour={tour}
        title={typeof hint === "string" ? hint : undefined}
        aria-label={`${title} — ${stateText}`}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border bg-[var(--oc-panel)] px-2.5 text-xs font-medium text-[var(--oc-ink)] transition-colors hover:border-[var(--oc-muted4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)] [&_svg]:h-3.5 [&_svg]:w-3.5 ${
          state === "error" ? "border-red-500/60" : state === "filled" ? "border-[var(--oc-ok)]/40" : "border-[var(--oc-line)]"
        }`}
      >
        <span aria-hidden="true" className="text-[var(--oc-muted2)]">{icon}</span>
        {title}
        {dot ? <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} /> : null}
      </button>
    );
  }
  const badge =
    state === "filled"
      ? { text: "Бөглөсөн", cls: "bg-[var(--oc-ok)]/12 text-[var(--oc-ok)]" }
      : state === "required"
        ? { text: "Заавал", cls: "bg-[var(--oc-warn)]/15 text-[var(--oc-warn)]" }
        : state === "error"
          ? { text: "Шалгана уу", cls: "bg-red-500/12 text-red-600" }
          : { text: "Заавал биш", cls: "bg-[var(--oc-panel2)] text-[var(--oc-muted3)]" };
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour={tour}
      className={`group flex min-w-0 items-center gap-3 rounded-[10px] border bg-[var(--oc-panel)] px-3 py-2.5 text-left transition-colors hover:border-[var(--oc-muted4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)] ${
        state === "error" ? "border-red-500/60" : "border-[var(--oc-line)]"
      }`}
    >
      <span
        aria-hidden="true"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--oc-panel2)] text-[var(--oc-ink)] [&_svg]:h-[17px] [&_svg]:w-[17px]"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-1.5">
          <b className="text-[13.5px] font-semibold text-[var(--oc-ink)]">{title}</b>
          <span className={`rounded-full px-1.5 py-px text-[10.5px] font-medium ${badge.cls}`}>{badge.text}</span>
        </span>
        <span className="truncate text-xs text-[var(--oc-muted3)]">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className="shrink-0 text-xs font-medium text-[var(--oc-accent-text)] group-hover:text-[var(--oc-ink)]"
      >
        {state === "filled" ? "Засах" : "Бүртгэх"} →
      </span>
    </button>
  );
}
