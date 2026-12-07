import Link from "next/link";

/**
 * Ерөнхий header-ийн түргэн хайлт: улсын дугаар/хуудасны дугаар/үйлчлүүлэгчээр.
 * Server component — энгийн GET form (JS шаардахгүй), /dashboard/orders
 * `?q=`-г дугаар, үйлчлүүлэгч, машинаар шүүдэг (orders/page.tsx).
 */
export function QuickSearch() {
  return (
    <form
      action="/dashboard/orders"
      method="get"
      role="search"
      className="w-full min-w-0 sm:w-auto sm:flex-[0_1_360px]"
    >
      <label
        htmlFor="quick-plate-search"
        className="flex h-11 items-center gap-2 rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel2)] px-3 text-[var(--oc-muted3)] transition-colors focus-within:border-[var(--oc-line2)] focus-within:bg-[var(--oc-panel)]"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="sr-only">Дугаараар хайх</span>
        <input
          id="quick-plate-search"
          name="q"
          type="search"
          inputMode="search"
          autoComplete="off"
          maxLength={40}
          placeholder="Улсын дугаар, хуудас, үйлчлүүлэгч хайх"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-[var(--oc-ink)] placeholder:text-[var(--oc-muted3)] focus:outline-none"
        />
      </label>
    </form>
  );
}

/** Header-ийн үндсэн үйлдэл — шинэ засварын хуудас. */
export function NewOrderButton() {
  return (
    <Link
      href="/dashboard/orders/new"
      className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-[var(--oc-accent)] px-4 text-sm font-semibold text-[var(--oc-carbon)] transition-opacity hover:opacity-90"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
      Шинэ хуудас
    </Link>
  );
}
