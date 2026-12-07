"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

export type TabItem = {
  id: string;
  label: string;
  /** Нэрийн хажууд жижиг тоо/шошго (ж: мөрийн тоо, үлдэгдэл). */
  badge?: ReactNode;
  /** Улаан цэг — тухайн табд алдаа/анхаарах зүйл байна. */
  alert?: boolean;
};

/**
 * Табын идэвхтэй төлөв + URL hash: `#tab-<id>` эсвэл самбар доторх аль нэг
 * элементийн id (ж: `#order-edit-form`) — тухайн элемент байгаа табыг нээж
 * тийш гүйлгэнэ. Самбарууд `data-tab="<id>"`-тай байна (TabPanel).
 */
export function useHashTabs(ids: string[], defaultId: string, rootRef: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState(defaultId);
  const idsKey = ids.join("|");

  const syncFromHash = useCallback(() => {
    const known = idsKey.split("|");
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (!hash) return;
    if (hash.startsWith("tab-")) {
      const id = hash.slice(4);
      if (known.includes(id)) setActive(id);
      return;
    }
    const target = document.getElementById(hash);
    const panel = target?.closest<HTMLElement>("[data-tab]");
    if (!target || !panel || !rootRef.current?.contains(panel)) return;
    const id = panel.dataset.tab;
    if (!id || !known.includes(id)) return;
    setActive(id);
    // Самбар харагдсаны дараа элемент рүү гүйлгэнэ; доторх <details>-ийг нээнэ.
    requestAnimationFrame(() => {
      const details = target.closest("details");
      if (details && !details.open) details.open = true;
      target.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }, [idsKey, rootRef]);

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
      if ((a.getAttribute("href") ?? "") === window.location.hash) requestAnimationFrame(syncFromHash);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [syncFromHash]);

  const select = useCallback((id: string) => {
    setActive(id);
    // Хуудсыг гүйлгэхгүйгээр hash-ийг шинэчилнэ (reload, хуваалцахад тухайн таб нээгдэнэ).
    history.replaceState(null, "", `#tab-${id}`);
  }, []);

  return { active, select };
}

export function TabList({
  uid,
  tabs,
  active,
  onSelect,
  label,
}: {
  uid: string;
  tabs: TabItem[];
  active: string;
  onSelect: (id: string) => void;
  label: string;
}) {
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.findIndex((t) => t.id === active);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onSelect(tabs[next].id);
    tabRefs.current[tabs[next].id]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="flex gap-1 overflow-x-auto rounded-[14px] border border-[var(--oc-line)] bg-[var(--oc-panel)] p-1 [scrollbar-width:none]"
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
            onClick={() => onSelect(t.id)}
            className={`relative inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--oc-accent-text)] ${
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
            {t.alert ? (
              <span aria-label="анхаарах зүйл байна" className="h-1.5 w-1.5 rounded-full bg-[var(--oc-accent-fill)]" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Табын самбар — DOM-д үлдэнэ (`hidden`): маягтын утга, төлөв алдагдахгүй. */
export function TabPanel({
  uid,
  id,
  active,
  children,
  className = "flex min-w-0 flex-col gap-4",
}: {
  uid: string;
  id: string;
  active: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="tabpanel"
      id={`${uid}-panel-${id}`}
      aria-labelledby={`${uid}-tab-${id}`}
      data-tab={id}
      hidden={id !== active}
      tabIndex={0}
      className={`${className} focus-visible:outline-none`}
    >
      {children}
    </div>
  );
}

/** Бие даасан хэсгүүдтэй хуудасны табууд (самбар бүр өөрийн агуулгатай). */
export function HashTabs({
  tabs,
  label,
  defaultTab,
}: {
  tabs: (TabItem & { content: ReactNode })[];
  label: string;
  defaultTab?: string;
}) {
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const { active, select } = useHashTabs(
    tabs.map((t) => t.id),
    defaultTab ?? tabs[0]?.id ?? "",
    rootRef,
  );
  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-4">
      <TabList uid={uid} tabs={tabs} active={active} onSelect={select} label={label} />
      {tabs.map((t) => (
        <TabPanel key={t.id} uid={uid} id={t.id} active={active}>
          {t.content}
        </TabPanel>
      ))}
    </div>
  );
}
