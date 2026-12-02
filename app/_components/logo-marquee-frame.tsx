"use client";

import { useState, type ReactNode } from "react";

/* Урсдаг туузыг гар/touch-оор зогсоох товч (WCAG 2.2.2 — 5 сек-ээс урт
   автомат хөдөлгөөнийг зогсоох боломжтой байх). Hover үед CSS-ээр мөн зогсоно. */
export function LogoMarqueeFrame({ children }: { children: ReactNode }) {
  const [paused, setPaused] = useState(false);
  return (
    <div className="relative">
      <div className={`logo-marquee ${paused ? "logo-marquee-paused" : ""}`}>{children}</div>
      <div className="mt-3 flex justify-center motion-reduce:hidden">
        <button
          type="button"
          onClick={() => setPaused((v) => !v)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-[12px] text-[var(--oc-muted2)] transition-colors hover:text-[var(--oc-ink)]"
        >
          <span aria-hidden="true">{paused ? "▶" : "❚❚"}</span>
          {paused ? "Үргэлжлүүлэх" : "Зогсоох"}
        </button>
      </div>
    </div>
  );
}
