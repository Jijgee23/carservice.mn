"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type OrderTab = {
  id: string;
  label: string;
  /** Табын нэрийн хажууд жижиг тоо/шошго (ж: мөрийн тоо, үлдэгдэл). */
  badge?: ReactNode;
  content: ReactNode;
};

/**
 * Засварын хуудасны дэлгэрэнгүйн табууд. Бүх самбар DOM-д үлдэнэ (`hidden`) —
 * табаар солиход маягтын бөглөсөн утга, нээлттэй modal-ийн төлөв алдагдахгүй.
 * URL hash-ийг дагана: `#tab-<id>` эсвэл самбар доторх аль нэг элементийн id
 * (ж: «Засах» → `#order-edit-form`) — тухайн элемент байгаа табыг нээж, тийш гүйлгэнэ.
 */
export function OrderTabs({ tabs, defaultTab }: { tabs: OrderTab[]; defaultTab?: string }) {
  const uid = useId();
  const [active, setActive] = useState(defaultTab ?? tabs[0]?.id);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const syncFromHash = useCallback(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (!hash) return;
    if (hash.startsWith("tab-")) {
      const id = hash.slice(4);
      if (tabs.some((t) => t.id === id)) setActive(id);
      return;
    }
    const target = document.getElementById(hash);
    const panel = target?.closest<HTMLElement>("[data-order-tab]");
    if (!target || !panel || !rootRef.current?.contains(panel)) return;
    const id = panel.dataset.orderTab;
    if (!id) return;
    setActive(id);
    // Самбар харагдсаны дараа элемент рүү гүйлгэнэ; доторх <details>-ийг нээнэ.
    requestAnimationFrame(() => {
      const details = target.closest("details");
      if (details && !details.open) details.open = true;
      target.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }, [tabs]);

  useEffect(() => {
    // Анх ачаалахад hash байвал тухайн таб руу (mount-ын дараа — hydration зөрөхгүй).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [syncFromHash]);

  // Hash солигдохгүй ижил холбоосыг (дахин дарсан) ч барина.
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href^='#']");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      if (href === window.location.hash) requestAnimationFrame(syncFromHash);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [syncFromHash]);

  function select(id: string, focus = false) {
    setActive(id);
    if (focus) tabRefs.current[id]?.focus();
    // Хуудсыг гүйлгэхгүйгээр hash-ийг шинэчилнэ (reload, хуваалцахад тухайн таб нээгдэнэ).
    history.replaceState(null, "", `#tab-${id}`);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.findIndex((t) => t.id === active);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    select(tabs[next].id, true);
  }

  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-4">
      <div
        role="tablist"
        aria-label="Засварын хуудасны хэсгүүд"
        onKeyDown={onKeyDown}
        className="-mx-1 flex gap-1 overflow-x-auto rounded-[14px] border border-[var(--oc-line)] bg-[var(--oc-panel)] p-1 [scrollbar-width:none]"
      >
        {tabs.map((t) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${uid}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(t.id)}
              className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--oc-accent-text)] ${
                selected
                  ? "bg-[var(--oc-ink)] font-semibold text-[var(--oc-panel)]"
                  : "text-[var(--oc-muted3)] hover:bg-[var(--oc-panel2)] hover:text-[var(--oc-ink)]"
              }`}
            >
              {t.label}
              {t.badge != null ? (
                <span
                  className={`rounded-full px-1.5 font-plex-mono text-[11px] font-medium ${
                    selected ? "bg-[var(--oc-panel)]/20" : "bg-[var(--oc-panel2)]"
                  }`}
                >
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${uid}-panel-${t.id}`}
          aria-labelledby={`${uid}-tab-${t.id}`}
          data-order-tab={t.id}
          hidden={t.id !== active}
          tabIndex={0}
          className="flex min-w-0 flex-col gap-4 focus-visible:outline-none"
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}
