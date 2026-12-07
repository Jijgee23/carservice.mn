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
}: {
  icon: ReactNode;
  title: string;
  hint: ReactNode;
  state: "empty" | "filled" | "required" | "error";
  onClick: () => void;
  tour?: string;
}) {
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
      className={`group flex min-w-0 flex-1 basis-[260px] items-start gap-3.5 rounded-xl border bg-[var(--oc-panel)] p-4 text-left transition-colors hover:border-[var(--oc-muted4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)] ${
        state === "error" ? "border-red-500/60" : "border-[var(--oc-line)]"
      }`}
    >
      <span
        aria-hidden="true"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-[var(--oc-panel2)] text-[var(--oc-ink)]"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <b className="text-[15px] font-semibold text-[var(--oc-ink)]">{title}</b>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>{badge.text}</span>
        </span>
        <span className="line-clamp-2 text-xs leading-[17px] text-[var(--oc-muted3)]">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-[13px] font-medium text-[var(--oc-accent-text)] group-hover:text-[var(--oc-ink)]"
      >
        {state === "filled" ? "Засах" : "Бүртгэх"} →
      </span>
    </button>
  );
}
