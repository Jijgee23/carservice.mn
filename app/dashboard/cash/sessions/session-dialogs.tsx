"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { closeCashSessionAction, getCloseSessionFiguresAction, openCashSessionAction, type CashActionState, type CloseFiguresResult } from "@/app/_actions/cash";
import { FormError } from "@/app/_components/auth-shell";
import { Btn, Field } from "@/app/_components/landing-ops-ui";
import { Modal } from "@/app/_components/modal";
import { formatPriceInput, formatTugrik, liveFormatPriceInput } from "@/lib/orders";
import type { LastClosedSession } from "@/lib/cash/session";
import { useRetainedFormAction } from "../use-retained-form-action";
import { methodRowLabel } from "./method-breakdown";
import { DiffBadge, fmtDateTime } from "./session-format";

/** Money string -> integer minor units (null when unparsable) so the live difference never drifts. */
function toCents(value: string): number | null {
  const cleaned = value.replace(/[\s,]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

const centsStr = (c: number) => String(c / 100);
const NOTE_MAX = 1000;

/** Төгрөгийн гүйлгээнд буй дэвсгэртүүд (их нь эхэндээ). Зоосыг «задгай» мөрөөр нийт дүнгээр нь оруулна. */
export const MNT_DENOMINATIONS = [20000, 10000, 5000, 1000, 500, 100, 50, 20, 10] as const;

/** Дэвсгэртийн задаргааг ээлжийн тайлбарт хадгалах богино мөр: "Дэвсгэрт: 20000×5, 1000×3; задгай 350". */
export function denominationLine(qty: Readonly<Record<number, number>>, looseCents: number): string {
  const parts = MNT_DENOMINATIONS.filter((d) => (qty[d] ?? 0) > 0).map((d) => `${d}×${qty[d]}`);
  const loose = looseCents > 0 ? `задгай ${centsStr(looseCents)}` : "";
  if (parts.length === 0 && !loose) return "";
  return `Дэвсгэрт: ${parts.join(", ")}${parts.length && loose ? "; " : ""}${loose}`;
}

/* ───────────────────────────── Касс нээх ───────────────────────────── */

/**
 * «Касс нээх». `previous` — салбарын сүүлд хаагдсан ээлж: эхний үлдэгдлийг түүний тоолсон дүнгээр урьдчилан бөглөнө
 * (касс ээлжээс ээлжид дамждаг). `branchName` null — энгийн багц (ганц салбар): салбарыг нууна.
 */
export function OpenSessionButton({
  branchId,
  branchName,
  previous = null,
  size = "md",
}: {
  branchId: string;
  branchName: string | null;
  previous?: LastClosedSession | null;
  size?: "md" | "sm";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn type="button" size={size} onClick={() => setOpen(true)}>
        Касс нээх
      </Btn>
      <Modal open={open} onClose={() => setOpen(false)} title={branchName == null ? "Касс нээх" : `Касс нээх · ${branchName}`}>
        {open ? <OpenForm branchId={branchId} branchName={branchName} previous={previous} onDone={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}

function OpenForm({ branchId, branchName, previous, onDone }: { branchId: string; branchName: string | null; previous: LastClosedSession | null; onDone: () => void }) {
  const router = useRouter();
  const carried = previous?.countedCash ?? null;
  const [opening, setOpening] = useState(carried != null ? formatPriceInput(carried) : "0");
  const [note, setNote] = useState("");
  const { state, pending, onSubmit } = useRetainedFormAction<CashActionState>(openCashSessionAction, () => {
    router.refresh();
    onDone();
  });
  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const openingCents = toCents(opening);
  const carriedCents = carried != null ? toCents(carried) : null;
  // Өмнөх ээлжийн тоолсон дүнгээс өөр эхний үлдэгдэл = ээлж хооронд кассаас мөнгө гарсан/орсон: шалтгааныг заавал бичүүлнэ.
  const mismatch = carriedCents != null && openingCents != null && openingCents !== carriedCents ? openingCents - carriedCents : null;
  const noteMissing = mismatch != null && note.trim().length === 0;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 p-5">
      <input type="hidden" name="openingCash" value={opening.replace(/,/g, "")} />
      <input type="hidden" name="branchId" value={branchId} />
      <FormError message={state && !state.ok && Object.keys(fieldErrors).length === 0 ? state.message : undefined} />
      {branchName == null ? (
        <FormError message={fieldErrors.branchId} />
      ) : (
        <Field label="Салбар" htmlFor="session-open-branch" error={fieldErrors.branchId}>
          <input id="session-open-branch" type="text" value={branchName} readOnly className="compact-input w-full" />
        </Field>
      )}

      {previous?.closedAt ? (
        <div className="rounded-lg border border-[var(--oc-line)] bg-[var(--oc-panel2)] px-4 py-3 text-sm flex flex-col gap-1">
          <div className="text-xs text-[var(--oc-muted3)]">Өмнөх ээлж</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--oc-ink2)]">
            <span>
              {fmtDateTime(previous.closedAt)}
              {previous.closedBy?.name ? ` · ${previous.closedBy.name}` : ""}
            </span>
            <DiffBadge difference={previous.difference} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--oc-muted3)]">Тоолж үлдээсэн бэлэн</span>
            <span className="font-semibold tabular-nums text-[var(--oc-ink)]">{formatTugrik(carried ?? "0")}</span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[var(--oc-muted3)]">Энэ салбарын анхны ээлж. Кассанд байгаа бэлэн мөнгийг тоолж оруулна уу.</p>
      )}

      <Field
        label="Эхний үлдэгдэл (₮)"
        htmlFor="session-open-cash"
        required
        error={fieldErrors.openingCash}
        hint={carried != null ? "Өмнөх ээлжийн тоолсон дүнгээр бөглөгдсөн. Кассаа тоолоод зөрвөл засна уу." : undefined}
      >
        <div className="flex gap-2">
          <input
            id="session-open-cash"
            type="text"
            inputMode="decimal"
            required
            autoFocus
            value={opening}
            onChange={(e) => setOpening(liveFormatPriceInput(e.target.value))}
            onBlur={(e) => setOpening(formatPriceInput(e.target.value))}
            className="compact-input w-full text-right tabular-nums text-base"
          />
          {mismatch != null && carried != null ? (
            <Btn type="button" variant="ghost" size="sm" onClick={() => setOpening(formatPriceInput(carried))}>
              Буцаах
            </Btn>
          ) : null}
        </div>
      </Field>
      {mismatch != null ? (
        <p role="status" className="text-xs text-[var(--oc-warn)] -mt-2">
          Өмнөх ээлжийн тоолсон дүнгээс {mismatch > 0 ? "+" : ""}
          {formatTugrik(centsStr(mismatch))} зөрүүтэй байна. Шалтгааныг тайлбарт бичнэ үү.
        </p>
      ) : null}

      <Field label="Тайлбар" htmlFor="session-open-note" required={mismatch != null} error={fieldErrors.note}>
        <textarea
          id="session-open-note"
          name="note"
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={mismatch != null ? "Жишээ: эзэн 50,000₮ авсан" : "Заавал биш"}
          className="compact-input w-full"
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Btn type="button" variant="ghost" size="md" onClick={onDone}>
          Болих
        </Btn>
        <Btn type="submit" size="md" disabled={pending || openingCents == null || noteMissing}>
          {pending ? "Нээж байна..." : "Касс нээх"}
        </Btn>
      </div>
    </form>
  );
}

/* ───────────────────────────── Касс хаах ───────────────────────────── */

/** «Касс хаах»: тоолох → шалгах → хаах. Тоонууд цонх нээгдэх үед шинээр ачаалагдана (хуудасны props хоцрох боломжтой). */
export function CloseSessionButton({ sessionId, size = "md", label = "Касс хаах" }: { sessionId: string; size?: "md" | "sm"; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn type="button" variant="danger" size={size} onClick={() => setOpen(true)}>
        {label}
      </Btn>
      <Modal open={open} onClose={() => setOpen(false)} title="Касс хаах" widthClassName="max-w-2xl">
        {open ? <CloseFormLoader sessionId={sessionId} onDone={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}

type CloseFigures = Extract<CloseFiguresResult, { ok: true }>;

function CloseFormLoader({ sessionId, onDone }: { sessionId: string; onDone: () => void }) {
  const [figures, setFigures] = useState<CloseFigures | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getCloseSessionFiguresAction(sessionId)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setError(null);
          setFigures(res);
        } else {
          setError(res.message);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Хүлээгдэх дүнг ачаалахад алдаа гарлаа.");
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, attempt]);

  if (figures) return <CloseForm sessionId={sessionId} figures={figures} onDone={onDone} />;
  if (error) {
    return (
      <div className="flex flex-col gap-4 p-5">
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Btn type="button" variant="ghost" size="md" onClick={onDone}>
            Болих
          </Btn>
          <Btn
            type="button"
            size="md"
            onClick={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Дахин оролдох
          </Btn>
        </div>
      </div>
    );
  }
  return (
    <div className="p-5 flex flex-col gap-3" aria-busy="true">
      <div className="h-24 rounded-lg bg-[var(--oc-panel2)] animate-pulse" />
      <div className="h-10 rounded-lg bg-[var(--oc-panel2)] animate-pulse" />
      <p className="text-sm text-[var(--oc-muted3)]">Хүлээгдэх дүнг ачаалж байна...</p>
    </div>
  );
}

function Steps({ step }: { step: "count" | "review" }) {
  const item = (n: number, label: string, active: boolean, done: boolean) => (
    <li className={`flex items-center gap-2 ${active ? "text-[var(--oc-ink)]" : "text-[var(--oc-muted3)]"}`} aria-current={active ? "step" : undefined}>
      <span
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
          active ? "bg-[var(--oc-accent-fill)] text-[var(--oc-on-accent)]" : done ? "bg-[var(--oc-ok)]/20 text-[var(--oc-ok)]" : "bg-[var(--oc-panel2)]"
        }`}
      >
        {done ? "✓" : n}
      </span>
      <span className="text-sm font-medium">{label}</span>
    </li>
  );
  return (
    <ol className="flex items-center gap-3">
      {item(1, "Тоолох", step === "count", step === "review")}
      <li aria-hidden className="h-px w-8 bg-[var(--oc-line)]" />
      {item(2, "Шалгаж хаах", step === "review", false)}
    </ol>
  );
}

function DiffLine({ cents, large = false }: { cents: number | null; large?: boolean }) {
  if (cents == null) return <span className="text-[var(--oc-muted3)]">—</span>;
  const size = large ? "text-lg" : "text-sm";
  if (cents === 0) return <span className={`${size} font-semibold text-[var(--oc-ok)]`}>✓ Тэнцсэн</span>;
  const tone = cents < 0 ? "text-red-400 light:text-red-600" : "text-[var(--oc-warn)]";
  return (
    <span className={`${size} font-semibold tabular-nums ${tone}`}>
      {cents < 0 ? "Дутуу " : "Илүү +"}
      {formatTugrik(centsStr(cents))}
    </span>
  );
}

function CloseForm({ sessionId, figures, onDone }: { sessionId: string; figures: CloseFigures; onDone: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<"count" | "review">("count");

  // ── Бэлэн мөнгө: нийт дүнгээр эсвэл дэвсгэртээр тоолно.
  const [mode, setMode] = useState<"total" | "notes">("total");
  const [counted, setCounted] = useState("");
  const [qty, setQty] = useState<Record<number, number>>({});
  const [loose, setLoose] = useState("");
  const looseCents = toCents(loose) ?? 0;
  const notesCents = MNT_DENOMINATIONS.reduce((sum, d) => sum + d * 100 * (qty[d] ?? 0), 0) + looseCents;
  const notesTouched = Object.values(qty).some((n) => n > 0) || looseCents > 0;
  const countedCents = mode === "notes" ? (notesTouched ? notesCents : null) : toCents(counted);
  const expectedCents = Math.round(Number(figures.expectedCash) * 100);
  const diffCents = countedCents == null ? null : countedCents - expectedCents;

  // ── Бусад арга: QPay системээр баталгаажна; бусдыг заавал биш тулгана.
  const groups = figures.byMethod.filter((g) => g.method !== "CASH");
  const keyOf = (g: { method: string; bank: string | null }) => `${g.method}:${g.bank ?? ""}`;
  const [methodCounted, setMethodCounted] = useState<Record<string, string>>({});
  const methodRows = groups.map((g) => {
    const k = keyOf(g);
    const expected = Math.round(Number(g.expected ?? g.net) * 100);
    const isQpay = g.method === "QPAY";
    const raw = methodCounted[k] ?? "";
    const c = isQpay ? null : toCents(raw);
    return { g, k, expected, isQpay, raw, c, d: c == null ? null : c - expected, invalid: !isQpay && raw.trim() !== "" && toCents(raw) == null };
  });
  const methodInvalid = methodRows.some((r) => r.invalid);
  const methodCountsJson = JSON.stringify(
    methodRows.filter((r) => !r.isQpay && r.c != null).map((r) => ({ method: r.g.method, bank: r.g.bank ?? "", counted: r.raw.replace(/[\s,]/g, "") })),
  );

  // ── Тайлбар: аль нэг зөрүү ≠ 0 бол заавал. Дэвсгэртээр тоолсон бол задаргааг тайлбарт хавсаргана.
  const [note, setNote] = useState("");
  const anyDiff = (diffCents != null && diffCents !== 0) || methodRows.some((r) => r.d != null && r.d !== 0);
  const breakdown = mode === "notes" ? denominationLine(qty, looseCents) : "";
  const finalNote = [note.trim(), breakdown].filter(Boolean).join("\n");
  const noteMissing = anyDiff && note.trim().length === 0;
  const noteTooLong = finalNote.length > NOTE_MAX;
  const canReview = countedCents != null && !methodInvalid && !noteMissing && !noteTooLong;

  const { state, pending, onSubmit } = useRetainedFormAction<CashActionState>(closeCashSessionAction, () => {
    router.refresh();
    onDone();
  });
  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const serverError = state && !state.ok ? [...new Set([state.message, ...Object.values(fieldErrors)].filter(Boolean))].join(" ") : undefined;

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    // Enter on the count step must never close the register: it only advances to the review.
    if (step === "count") {
      e.preventDefault();
      if (canReview) setStep("review");
      return;
    }
    onSubmit(e);
  }

  const panel = "rounded-lg border border-[var(--oc-line)] bg-[var(--oc-panel2)]";
  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="countedCash" value={countedCents == null ? "" : centsStr(countedCents)} />
      <input type="hidden" name="methodCounts" value={methodCountsJson} />
      <input type="hidden" name="note" value={finalNote} />
      <Steps step={step} />

      {step === "count" ? (
        <>
          {/* Хүлээгдэх бэлэн мөнгийг тэгшитгэлээр нь харуулна — касст яагаад ийм дүн байх ёстойг ойлгомжтой болгоно. */}
          <section className={`${panel} px-4 py-3 flex flex-col gap-1.5 text-sm`} aria-label="Хүлээгдэх бэлэн мөнгө">
            <div className="flex justify-between text-[var(--oc-muted2)]">
              <span>Эхний үлдэгдэл</span>
              <span className="tabular-nums">{formatTugrik(figures.openingCash)}</span>
            </div>
            <div className="flex justify-between text-[var(--oc-muted2)]">
              <span>+ Бэлэн орлого</span>
              <span className="tabular-nums">{formatTugrik(figures.cashIn)}</span>
            </div>
            <div className="flex justify-between text-[var(--oc-muted2)]">
              <span>− Бэлэн зарлага</span>
              <span className="tabular-nums">{formatTugrik(figures.cashOut)}</span>
            </div>
            <div className="flex justify-between border-t border-[var(--oc-line)] pt-1.5 font-semibold text-[var(--oc-ink)]">
              <span>Касст байх ёстой</span>
              <span className="tabular-nums text-base">{formatTugrik(figures.expectedCash)}</span>
            </div>
          </section>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--oc-ink2)]">
                Тоолсон бэлэн мөнгө<span className="text-red-400" aria-hidden> *</span>
              </span>
              <div role="group" aria-label="Тоолох арга" className="inline-flex rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] p-0.5">
                {(
                  [
                    ["total", "Нийт дүнгээр"],
                    ["notes", "Дэвсгэртээр"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                    className={`rounded-[8px] px-3 py-1 text-xs transition-colors ${
                      mode === value ? "bg-[var(--oc-line)] text-[var(--oc-ink)] font-medium" : "text-[var(--oc-muted3)] hover:text-[var(--oc-ink)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {mode === "total" ? (
              <input
                id="session-close-counted"
                aria-label="Тоолсон бэлэн мөнгө (₮)"
                type="text"
                inputMode="decimal"
                autoFocus
                value={counted}
                onChange={(e) => setCounted(liveFormatPriceInput(e.target.value))}
                onBlur={(e) => setCounted(formatPriceInput(e.target.value))}
                placeholder="0"
                className="compact-input w-full text-right tabular-nums text-lg"
              />
            ) : (
              <div className={`${panel} p-3`}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                  {MNT_DENOMINATIONS.map((d) => {
                    const n = qty[d] ?? 0;
                    return (
                      <label key={d} className="grid grid-cols-[5.5rem_1fr_6rem] items-center gap-2 text-sm">
                        <span className="tabular-nums text-[var(--oc-ink2)]">{formatTugrik(String(d))}</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          aria-label={`${d}₮ дэвсгэртийн тоо`}
                          value={n === 0 ? "" : n}
                          placeholder="0"
                          onChange={(e) => {
                            const v = Math.max(0, Math.min(100000, Math.floor(Number(e.target.value) || 0)));
                            setQty((prev) => ({ ...prev, [d]: v }));
                          }}
                          className="compact-input w-full text-right tabular-nums"
                        />
                        <span className="text-right tabular-nums text-xs text-[var(--oc-muted3)]">{n ? formatTugrik(String(d * n)) : ""}</span>
                      </label>
                    );
                  })}
                  <label className="grid grid-cols-[5.5rem_1fr_6rem] items-center gap-2 text-sm">
                    <span className="text-[var(--oc-ink2)]">Зоос, задгай</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label="Зоос, задгай мөнгөний нийт дүн"
                      value={loose}
                      onChange={(e) => setLoose(liveFormatPriceInput(e.target.value))}
                      onBlur={(e) => setLoose(formatPriceInput(e.target.value))}
                      placeholder="0"
                      className="compact-input w-full text-right tabular-nums"
                    />
                    <span />
                  </label>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--oc-line)] pt-2 text-sm">
                  <span className="text-xs text-[var(--oc-muted3)]">Нийт тоолсон · задаргаа нь тайлбарт хадгалагдана</span>
                  <span className="font-semibold tabular-nums text-[var(--oc-ink)] text-base">{formatTugrik(centsStr(notesCents))}</span>
                </div>
              </div>
            )}

            <div className={`${panel} px-4 py-3 flex items-center justify-between`} aria-live="polite">
              <span className="text-sm text-[var(--oc-muted3)]">Зөрүү</span>
              <DiffLine cents={diffCents} large />
            </div>
          </div>

          {methodRows.length > 0 ? (
            <details className="group" open={methodRows.some((r) => r.raw !== "")}>
              <summary className="cursor-pointer select-none text-sm font-medium text-[var(--oc-ink)] list-none flex flex-wrap items-center gap-1.5">
                <span aria-hidden className="inline-block transition-transform group-open:rotate-90">›</span>
                Бусад төлбөрийн арга ({methodRows.length})
                <span className="text-xs font-normal text-[var(--oc-muted3)]">— тулгах нь заавал биш</span>
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                {methodRows.map((r) => (
                  <div key={r.k} className={`${panel} px-4 py-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 items-center text-sm`}>
                    <div>
                      <div className="text-[var(--oc-ink)]">{methodRowLabel(r.g)}</div>
                      <div className="text-xs text-[var(--oc-muted3)]">Хүлээгдэх {formatTugrik(centsStr(r.expected))}</div>
                    </div>
                    {r.isQpay ? (
                      <span className="text-xs text-[var(--oc-ok)]">✓ Системээр баталгаажсан</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Btn
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Хуулга/POS-ийн дүн хүлээгдэхтэй тэнцүү гэж тэмдэглэх"
                          onClick={() => setMethodCounted((prev) => ({ ...prev, [r.k]: formatPriceInput(centsStr(r.expected)) }))}
                        >
                          = Тэнцүү
                        </Btn>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Тоолсон · ${methodRowLabel(r.g)}`}
                          value={r.raw}
                          onChange={(e) => setMethodCounted((prev) => ({ ...prev, [r.k]: liveFormatPriceInput(e.target.value) }))}
                          onBlur={(e) => setMethodCounted((prev) => ({ ...prev, [r.k]: formatPriceInput(e.target.value) }))}
                          placeholder="Тоолсон дүн"
                          className="compact-input w-36 text-right tabular-nums"
                        />
                      </div>
                    )}
                    {!r.isQpay && r.raw !== "" ? (
                      <>
                        <span className="text-xs text-[var(--oc-muted3)]">Зөрүү</span>
                        <span className="text-right">
                          {r.invalid ? <span className="text-xs text-red-400 light:text-red-600">Дүн буруу</span> : <DiffLine cents={r.d} />}
                        </span>
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
            </details>
          ) : null}

          <Field
            label={anyDiff ? "Зөрүүний тайлбар" : "Тайлбар"}
            htmlFor="session-close-note"
            required={anyDiff}
            error={noteTooLong ? `Тайлбар ${NOTE_MAX} тэмдэгтээс хэтэрлээ.` : undefined}
          >
            <textarea
              id="session-close-note"
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={anyDiff ? "Зөрүү гарсан шалтгаан, жишээ нь: хариултыг буруу өгсөн" : "Заавал биш"}
              className="compact-input w-full"
            />
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--oc-muted3)]">
              {countedCents == null ? "Тоолсон дүнгээ оруулна уу." : noteMissing ? "Зөрүүтэй тул тайлбар бичнэ үү." : ""}
            </p>
            <div className="flex gap-2 ml-auto">
              <Btn type="button" variant="ghost" size="md" onClick={onDone}>
                Болих
              </Btn>
              <Btn type="submit" size="md" disabled={!canReview}>
                Шалгах →
              </Btn>
            </div>
          </div>
        </>
      ) : (
        <>
          <FormError message={serverError} />
          <section className={`${panel} divide-y divide-[var(--oc-line)] text-sm`} aria-label="Хаалтын хураангуй">
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-[var(--oc-muted3)]">Касст байх ёстой</span>
              <span className="tabular-nums text-[var(--oc-ink)]">{formatTugrik(figures.expectedCash)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-[var(--oc-muted3)]">Тоолсон</span>
              <span className="tabular-nums font-semibold text-[var(--oc-ink)]">{formatTugrik(centsStr(countedCents ?? 0))}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between items-center">
              <span className="text-[var(--oc-muted3)]">Зөрүү</span>
              <DiffLine cents={diffCents} large />
            </div>
            {methodRows
              .filter((r) => r.c != null)
              .map((r) => (
                <div key={r.k} className="px-4 py-2.5 flex justify-between items-center gap-3">
                  <span className="text-[var(--oc-muted3)]">
                    {methodRowLabel(r.g)} · {formatTugrik(centsStr(r.c ?? 0))}
                  </span>
                  <DiffLine cents={r.d} />
                </div>
              ))}
            {finalNote ? (
              <div className="px-4 py-2.5">
                <div className="text-xs text-[var(--oc-muted3)] mb-0.5">Тайлбар</div>
                <div className="whitespace-pre-line text-[var(--oc-ink2)]">{finalNote}</div>
              </div>
            ) : null}
          </section>
          <p className="text-xs text-[var(--oc-muted3)]">
            Хаасны дараа хүлээгдэх, тоолсон дүн болон зөрүү хадгалагдаж өөрчлөгдөхгүй, энэ ээлжийн бичлэгүүд түгжигдэнэ. Дараагийн ээлжийн эхний
            үлдэгдлийг <b className="text-[var(--oc-ink2)]">{formatTugrik(centsStr(countedCents ?? 0))}</b> гэж санал болгоно.
          </p>
          <div className="flex justify-between gap-2">
            <Btn type="button" variant="ghost" size="md" onClick={() => setStep("count")} disabled={pending}>
              ← Засах
            </Btn>
            <Btn type="submit" variant="danger" size="md" disabled={pending || !canReview} autoFocus>
              {pending ? "Хааж байна..." : "Касс хаах"}
            </Btn>
          </div>
        </>
      )}
    </form>
  );
}
