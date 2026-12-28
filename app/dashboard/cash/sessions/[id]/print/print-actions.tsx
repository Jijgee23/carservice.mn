"use client";

import { btnClass } from "@/app/_components/landing-ops-ui";

/** Screen-only «Хэвлэх» (browser print dialog → printer or «Save as PDF»). */
export function PrintSessionButton() {
  return (
    <button type="button" onClick={() => window.print()} className={btnClass("primary", "md")}>
      Хэвлэх
    </button>
  );
}
