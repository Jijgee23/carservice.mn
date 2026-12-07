"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { SERVICE_ITEM_STATUS_LABEL, type ServiceItemStatus } from "@/lib/orders";

/**
 * Мөрийн явцын dropdown — native <select>-ийн оронд. Hover-той төхөөрөмжид
 * хулганаа авчрахад нээгдэнэ, бусад үед дарж нээнэ (гар/дэлгэц уншигчид
 * role=menu + menuitemradio). Хүснэгт `overflow-x-auto` дотор байдаг тул цэс
 * `position: fixed`-ээр trigger-ийн координатад байрлана (тайрагдахгүй).
 */
const TONE: Record<ServiceItemStatus, { pill: string; dot: string }> = {
  PENDING: {
    pill: "border-[var(--oc-line)] bg-[var(--oc-panel2)] text-[var(--oc-ink2)]",
    dot: "bg-[var(--oc-muted3)]",
  },
  IN_PROGRESS: {
    pill: "border-sky-500/30 bg-sky-500/10 text-sky-300 light:border-sky-300 light:bg-sky-50 light:text-sky-700",
    dot: "bg-sky-500",
  },
  COMPLETED: {
    pill: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 light:border-emerald-300 light:bg-emerald-50 light:text-emerald-700",
    dot: "bg-emerald-500",
  },
  CANCELLED: {
    pill: "border-red-500/30 bg-red-500/10 text-red-400 light:border-red-300 light:bg-red-50 light:text-red-700",
    dot: "bg-red-500",
  },
};

const MENU_W = 184;
const CLOSE_DELAY = 160;

export function ItemStatusMenu({
  value,
  options,
  disabled,
  pending,
  title,
  onSelect,
}: {
  value: ServiceItemStatus;
  options: readonly ServiceItemStatus[];
  disabled: boolean;
  pending: boolean;
  title: string;
  onSelect: (next: ServiceItemStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuId = useId();
  const inactive = disabled || pending;

  const place = useCallback(() => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const menuH = options.length * 36 + 10;
    const up = window.innerHeight - r.bottom < menuH + 12 && r.top > menuH + 12;
    const left = Math.min(Math.max(8, r.right - MENU_W), window.innerWidth - MENU_W - 8);
    setPos({ top: up ? r.top - 6 : r.bottom + 6, left, up });
  }, [options.length]);

  const show = useCallback(() => {
    if (inactive) return;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    place();
    setOpen(true);
  }, [inactive, place]);

  const hide = useCallback((now = false) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (now) setOpen(false);
    else closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY);
  }, []);

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  // Нээлттэй үед: гадна дарах, гүйлгэх, хэмжээ өөрчлөхөд хаана.
  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false);
    }
    function onScroll(e: Event) {
      if (menuRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }
    const onResize = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const canHover = () => typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  function focusItem(idx: number) {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]");
    if (!items?.length) return;
    items[(idx + items.length) % items.length]?.focus();
  }

  function pick(s: ServiceItemStatus) {
    hide(true);
    triggerRef.current?.focus();
    if (s !== value) onSelect(s);
  }

  const tone = TONE[value];

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => canHover() && show()}
      onMouseLeave={() => canHover() && hide()}
    >
      <button
        ref={triggerRef}
        type="button"
        title={title}
        disabled={inactive}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? hide(true) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            show();
            requestAnimationFrame(() => focusItem(Math.max(0, options.indexOf(value))));
          } else if (e.key === "Escape") hide(true);
        }}
        className={`group inline-flex h-9 w-[9.5rem] items-center gap-2 rounded-full border pl-2.5 pr-2 text-[13px] font-medium transition-[box-shadow,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)] sm:h-7 sm:text-xs ${tone.pill} ${
          inactive ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:shadow-sm"
        } ${open ? "shadow-sm ring-2 ring-[var(--oc-line)]" : ""}`}
      >
        {pending ? (
          <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-ping rounded-full bg-current" />
        ) : (
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
        )}
        <span className="min-w-0 flex-1 truncate text-left">{SERVICE_ITEM_STATUS_LABEL[value]}</span>
        <svg
          aria-hidden="true"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`shrink-0 opacity-60 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && pos ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Явц сонгох"
          onMouseEnter={() => canHover() && show()}
          onKeyDown={(e) => {
            const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]") ?? []);
            const i = items.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === "ArrowDown") {
              e.preventDefault();
              focusItem(i + 1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              focusItem(i - 1);
            } else if (e.key === "Home") {
              e.preventDefault();
              focusItem(0);
            } else if (e.key === "End") {
              e.preventDefault();
              focusItem(items.length - 1);
            } else if (e.key === "Escape" || e.key === "Tab") {
              hide(true);
              if (e.key === "Escape") triggerRef.current?.focus();
            }
          }}
          style={{
            position: "fixed",
            left: pos.left,
            width: MENU_W,
            ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
          }}
          className={`z-[60] flex flex-col gap-0.5 rounded-xl border border-[var(--oc-line)] bg-[var(--oc-panel)] p-1 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.28)] ${
            pos.up ? "origin-bottom-right" : "origin-top-right"
          } animate-[oc-menu-in_120ms_ease-out]`}
        >
          {/* Trigger ба цэсийн хоорондох 6px зайд хулгана гарахад хаагдахгүй гүүр. */}
          <span aria-hidden="true" className={`absolute inset-x-0 h-2 ${pos.up ? "-bottom-2" : "-top-2"}`} />
          {options.map((s) => {
            const on = s === value;
            return (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => pick(s)}
                className={`flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors focus-visible:outline-none ${
                  on
                    ? "bg-[var(--oc-panel2)] font-semibold text-[var(--oc-ink)]"
                    : "text-[var(--oc-ink2)] hover:bg-[var(--oc-panel2)] focus-visible:bg-[var(--oc-panel2)]"
                }`}
              >
                <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${TONE[s].dot}`} />
                <span className="flex-1">{SERVICE_ITEM_STATUS_LABEL[s]}</span>
                {on ? (
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-[var(--oc-accent-text)]">
                    <path d="M5 12l5 5 9-10" />
                  </svg>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
