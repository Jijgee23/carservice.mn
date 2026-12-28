"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { getSessionDetail } from "@/lib/cash/session";
import { formatTugrik, ORDER_PAYMENT_METHOD_LABEL } from "@/lib/orders";
import { fmtDateTime } from "../session-format";

export type DetailEntry = Awaited<ReturnType<typeof getSessionDetail>>["entries"][number];

type Direction = "ALL" | "INCOME" | "EXPENSE";

/** Ээлжийн бичлэгүүд: чиглэл/аргаар шүүх, хайх (харилцагч, захиалгын №, ангилал, тайлбар), шүүсэн дүнгийн нийлбэр. */
export function SessionEntries({ entries }: { entries: DetailEntry[] }) {
  const [direction, setDirection] = useState<Direction>("ALL");
  const [method, setMethod] = useState<string>("ALL");
  const [q, setQ] = useState("");

  const methods = useMemo(() => [...new Set(entries.map((e) => e.method))], [entries]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (direction !== "ALL" && e.direction !== direction) return false;
      if (method !== "ALL" && e.method !== method) return false;
      if (!needle) return true;
      const hay = [e.customer?.name, e.counterparty, e.orderNumber, e.type.name, e.note, e.bankLabel].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(needle);
    });
  }, [entries, direction, method, q]);

  const sums = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const e of filtered) {
      const c = Math.round(Number(e.amount) * 100);
      if (e.direction === "INCOME") inc += c;
      else exp += c;
    }
    return { inc: String(inc / 100), exp: String(exp / 100) };
  }, [filtered]);

  const pill = (active: boolean) =>
    `rounded-[8px] px-3 py-1 text-xs transition-colors ${active ? "bg-[var(--oc-line)] text-[var(--oc-ink)] font-medium" : "text-[var(--oc-muted3)] hover:text-[var(--oc-ink)]"}`;
  const count = (d: Direction) => (d === "ALL" ? entries.length : entries.filter((e) => e.direction === d).length);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-[var(--oc-line)]">
        <div role="group" aria-label="Чиглэл" className="inline-flex rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] p-0.5">
          {(
            [
              ["ALL", "Бүгд"],
              ["INCOME", "Орлого"],
              ["EXPENSE", "Зарлага"],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={direction === v} onClick={() => setDirection(v)} className={pill(direction === v)}>
              {label} <span className="text-[var(--oc-muted3)]">{count(v)}</span>
            </button>
          ))}
        </div>
        {methods.length > 1 ? (
          <select aria-label="Төлбөрийн арга" value={method} onChange={(e) => setMethod(e.target.value)} className="compact-input w-auto text-xs">
            <option value="ALL">Бүх арга</option>
            {methods.map((m) => (
              <option key={m} value={m}>
                {ORDER_PAYMENT_METHOD_LABEL[m] ?? m}
              </option>
            ))}
          </select>
        ) : null}
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Хайх: харилцагч, захиалга №, тайлбар"
          aria-label="Бичлэг хайх"
          className="compact-input w-full sm:w-64 sm:ml-auto text-xs"
        />
      </div>
      {filtered.length === 0 ? (
        <p className="px-5 py-6 text-sm text-[var(--oc-muted3)]">Шүүлтүүрт таарах бичлэг алга.</p>
      ) : (
        <EntriesTable entries={filtered} />
      )}
      <div className="flex flex-wrap justify-end gap-x-5 gap-y-1 px-5 py-2.5 border-t border-[var(--oc-line)] text-xs text-[var(--oc-muted3)]">
        <span>{filtered.length} бичлэг</span>
        <span>
          Орлого <b className="tabular-nums text-[var(--oc-ink)]">{formatTugrik(sums.inc)}</b>
        </span>
        <span>
          Зарлага <b className="tabular-nums text-[var(--oc-ink)]">{formatTugrik(sums.exp)}</b>
        </span>
      </div>
    </>
  );
}

export function EntriesTable({ entries, showVoid }: { entries: DetailEntry[]; showVoid?: boolean }) {
  const th = "font-plex-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--oc-muted3)] font-medium px-4 py-3";
  return (
    <div className="overflow-auto">
      <table className="w-full min-w-[720px]">
        <thead>
          <tr className="border-b border-[var(--oc-line)]">
            <th className={`${th} text-left`}>Огноо</th>
            <th className={`${th} text-left`}>Ангилал</th>
            <th className={`${th} text-left`}>Арга</th>
            <th className={`${th} text-right`}>Дүн</th>
            <th className={`${th} text-left`}>Харилцагч / Тайлбар</th>
            <th className={`${th} text-left`}>{showVoid ? "Хүчингүй болсон" : "Бүртгэсэн"}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--oc-line)]">
          {entries.map((e) => {
            const expense = e.direction === "EXPENSE";
            return (
              <tr key={e.id}>
                <td className="px-4 py-2.5 font-plex-mono text-xs text-[var(--oc-muted2)] whitespace-nowrap">{fmtDateTime(e.occurredAt)}</td>
                <td className="px-4 py-2.5 text-sm text-[var(--oc-ink2)]">{e.type.name}</td>
                <td className="px-4 py-2.5 text-sm text-[var(--oc-ink2)]">
                  {ORDER_PAYMENT_METHOD_LABEL[e.method] ?? e.method}
                  {e.bankLabel ? (
                    <div className="text-xs text-[var(--oc-muted3)] whitespace-nowrap">
                      {e.bankLabel}
                      {e.bankHint ? ` ${e.bankHint}` : ""}
                      {e.bankIsTest ? " · Туршилт" : ""}
                    </div>
                  ) : null}
                </td>
                <td
                  className={`px-4 py-2.5 text-right text-sm font-medium tabular-nums whitespace-nowrap ${
                    expense ? "text-red-400 light:text-red-600" : "text-[var(--oc-ok)]"
                  }`}
                >
                  {expense ? "−" : "+"}
                  {formatTugrik(e.amount)}
                </td>
                <td className="px-4 py-2.5 text-sm text-[var(--oc-ink2)]">
                  {e.customer?.name ?? e.counterparty ?? "—"}
                  {e.orderId ? (
                    <div>
                      <Link href={`/dashboard/orders/${e.orderId}`} className="text-xs text-[var(--oc-accent)] hover:text-[var(--oc-accent-hi)]">
                        {e.orderNumber ? `Захиалга #${e.orderNumber}` : "Захиалга"}
                      </Link>
                    </div>
                  ) : null}
                  {e.note ? <div className="text-xs text-[var(--oc-muted4)]">{e.note}</div> : null}
                </td>
                <td className="px-4 py-2.5 text-sm text-[var(--oc-ink2)]">
                  {showVoid ? (
                    <>
                      {e.voidedAt ? fmtDateTime(e.voidedAt) : "—"}
                      {e.voidReason ? <div className="text-xs text-[var(--oc-muted4)]">{e.voidReason}</div> : null}
                    </>
                  ) : e.isSystem ? (
                    <span className="text-xs text-[var(--oc-muted3)]">Систем</span>
                  ) : (
                    (e.createdBy?.name ?? "—")
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
