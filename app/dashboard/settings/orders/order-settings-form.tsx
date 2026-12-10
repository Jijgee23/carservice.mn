"use client";

import { useActionState, useMemo, useState } from "react";
import {
  type OrderSettingsActionState,
  updateOrderSettingsAction,
} from "@/app/_actions/order-settings";
import { Field, FormError } from "@/app/_components/auth-shell";
import { Btn } from "@/app/_components/landing-ops-ui";
import {
  CHECKLIST_LABEL_MAX,
  CHECKLIST_MAX_ITEMS,
  INTAKE_PHOTOS_REQUIRED_MAX,
  NUMBER_PADDING_MAX,
  NUMBER_PADDING_MIN,
  NUMBER_PREFIX_MAX,
  PRINT_FOOTER_NOTE_MAX,
  PRINT_HEADER_NOTE_MAX,
  ASSIGNMENT_MODES,
  ASSIGNMENT_MODE_LABEL,
  formatOrderNumber,
  type ChecklistItemDef,
  type OrderSettings,
} from "@/lib/orders/order-settings";

/** Нягт картын хэсэг: жижиг гарчиг + нэг мөр тайлбар. */
function Section({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)]">
      <header className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5 border-b border-[var(--oc-line2)]">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--oc-ink)]">{title}</h2>
          {description ? <p className="text-xs text-[var(--oc-muted3)] mt-0.5">{description}</p> : null}
        </div>
        {aside}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** Нэг мөрт switch: шошго зүүн талд, switch баруун талд (жагсаалтад хуваагчтай). */
function SwitchRow({
  checked,
  onChange,
  title,
  description,
  error,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  description?: string;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <div className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className={`text-sm text-[var(--oc-ink2)] ${disabled ? "opacity-50" : ""}`}>{title}</div>
          {description ? <div className="text-xs text-[var(--oc-muted3)] mt-0.5">{description}</div> : null}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            checked
              ? "border-[var(--oc-accent)] bg-[var(--oc-accent)]"
              : "border-[var(--oc-line2)] bg-[var(--oc-panel2)] hover:border-[var(--oc-accent-hi)]"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : "translate-x-0"}`}
            style={{ height: 18, width: 18 }}
          />
        </button>
      </div>
      {error ? <p className="mt-1 text-xs text-red-400 light:text-red-600">{error}</p> : null}
    </div>
  );
}

/** Цөөн сонголттой нэг мөрийн сегмент (radiogroup). */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex w-full rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel2)] p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              active
                ? "bg-[var(--oc-panel)] text-[var(--oc-ink)] shadow-sm ring-1 ring-[var(--oc-accent)]/40"
                : "text-[var(--oc-muted3)] hover:text-[var(--oc-ink)]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const ASSIGNMENT_MODE_HINT: Record<OrderSettings["assignmentMode"], string> = {
  order: "Засварын хуудас бүрт нэг хариуцах мастер сонгоно.",
  item: "Ажил (мөр) бүрт гүйцэтгэх засварчин сонгоно. Сонгоогүй мөрийг хуудасны мастер гүйцэтгэсэн гэж тооцно.",
  none: "Ганц засварчинтай газарт. Засварчин сонгох талбар, мастерын тайлан харагдахгүй.",
};

let tmpSeq = 0;
const tmpId = () => `new${Date.now().toString(36)}${(tmpSeq++).toString(36)}`;

export function OrderSettingsForm({
  initial,
  year,
  canCloseUnpaidLabel,
}: {
  initial: OrderSettings;
  year: number;
  /** Төлбөр дутуу хаах эрхийн нэр (тайлбарт). */
  canCloseUnpaidLabel: string;
}) {
  const [state, formAction, pending] = useActionState<OrderSettingsActionState, FormData>(
    updateOrderSettingsAction,
    null,
  );
  const [s, setS] = useState<OrderSettings>(initial);
  const [dirty, setDirty] = useState(false);
  const set = <K extends keyof OrderSettings>(k: K, v: OrderSettings[K]) => {
    setDirty(true);
    setS((prev) => ({ ...prev, [k]: v }));
  };
  const fe = state?.fieldErrors ?? {};

  const sample = useMemo(() => {
    const pad = Math.min(Math.max(Number(s.numberPadding) || NUMBER_PADDING_MIN, NUMBER_PADDING_MIN), NUMBER_PADDING_MAX);
    return formatOrderNumber({ ...s, numberPadding: pad }, 1, year);
  }, [s, year]);

  function updateItem(i: number, label: string) {
    const next = [...s.intakeChecklist];
    next[i] = { ...next[i], label };
    set("intakeChecklist", next);
  }
  function moveItem(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= s.intakeChecklist.length) return;
    const next = [...s.intakeChecklist];
    [next[i], next[j]] = [next[j], next[i]];
    set("intakeChecklist", next);
  }
  function removeItem(i: number) {
    set("intakeChecklist", s.intakeChecklist.filter((_, k) => k !== i));
  }
  function addItem() {
    if (s.intakeChecklist.length >= CHECKLIST_MAX_ITEMS) return;
    set("intakeChecklist", [...s.intakeChecklist, { id: tmpId(), label: "" } as ChecklistItemDef]);
  }

  const divided = "divide-y divide-[var(--oc-line2)]";

  return (
    <form
      action={(fd) => {
        fd.set("settings", JSON.stringify(s));
        setDirty(false);
        formAction(fd);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      {state?.ok && state.message && !dirty ? (
        <div className="bg-[var(--oc-ok)]/10 border border-[var(--oc-ok)]/25 rounded-lg px-3 py-2 text-sm text-[var(--oc-ok)]">
          {state.message}
        </div>
      ) : null}
      <FormError message={state?.message && !state.ok ? state.message : undefined} />

      {/* Хоёр бие даасан багана — өндөр нь өөр картууд хоосон зай үүсгэхгүй. */}
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-4">
          <Section
            title="Дугаарлалт"
            description="Шинэ хуудасны дугаар. Өмнөх дугаар өөрчлөгдөхгүй."
            aside={
              <span className="shrink-0 rounded-md bg-[var(--oc-panel2)] px-2 py-1 font-plex-mono text-sm text-[var(--oc-ink)]" title="Жишээ">
                {sample}
              </span>
            }
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Угтвар" htmlFor="numberPrefix" error={fe.numberPrefix} hint={`≤${NUMBER_PREFIX_MAX}, заавал биш`}>
                <input
                  id="numberPrefix"
                  type="text"
                  maxLength={NUMBER_PREFIX_MAX}
                  value={s.numberPrefix}
                  onChange={(e) => set("numberPrefix", e.target.value)}
                  placeholder="ж: ZS-"
                  className={`auth-input ${fe.numberPrefix ? "border-red-500/50" : ""}`}
                />
              </Field>
              <Field label="Оронгийн тоо" htmlFor="numberPadding" error={fe.numberPadding} hint={`${NUMBER_PADDING_MIN}–${NUMBER_PADDING_MAX}`}>
                <input
                  id="numberPadding"
                  type="number"
                  min={NUMBER_PADDING_MIN}
                  max={NUMBER_PADDING_MAX}
                  value={s.numberPadding}
                  onChange={(e) => set("numberPadding", Number(e.target.value))}
                  className={`auth-input ${fe.numberPadding ? "border-red-500/50" : ""}`}
                />
              </Field>
            </div>
            <div className="mt-3 border-t border-[var(--oc-line2)] pt-2.5">
              <SwitchRow
                checked={s.numberIncludeYear}
                onChange={(v) => set("numberIncludeYear", v)}
                title="Он оруулах"
                description="Жил бүр 1-ээс эхэлнэ."
              />
            </div>
          </Section>

          <Section title="Засварчин оноох" description={ASSIGNMENT_MODE_HINT[s.assignmentMode]}>
            <Segmented
              ariaLabel="Засварчин оноох"
              value={s.assignmentMode}
              onChange={(v) => set("assignmentMode", v)}
              options={ASSIGNMENT_MODES.map((m) => ({ value: m, label: ASSIGNMENT_MODE_LABEL[m] }))}
            />
            {fe.assignmentMode ? <p className="mt-1 text-xs text-red-400 light:text-red-600">{fe.assignmentMode}</p> : null}
          </Section>

          <Section title="Нээх үеийн шаардлага" description="Хуудас нээхэд заавал бөглөх (вэб, апп).">
            <div className={divided}>
              <SwitchRow
                checked={s.assignmentMode !== "none" && s.requireAssignee}
                onChange={(v) => set("requireAssignee", v)}
                disabled={s.assignmentMode === "none"}
                title="Хариуцах мастер заавал"
                description={s.assignmentMode === "none" ? "Засварчин сонгуулахгүй горимд хамаарахгүй." : undefined}
              />
              <SwitchRow checked={s.requireMileage} onChange={(v) => set("requireMileage", v)} title="Гүйлт (км) заавал" />
              <SwitchRow checked={s.requireSignature} onChange={(v) => set("requireSignature", v)} title="Үйлчлүүлэгчийн гарын үсэг заавал" />
              <SwitchRow
                checked={s.requireChecklist}
                onChange={(v) => set("requireChecklist", v)}
                title="Шалгах жагсаалт бүрэн бөглөх"
                error={fe.requireChecklist}
              />
              <div className="flex items-center gap-3 py-2.5 last:pb-0">
                <label htmlFor="minIntakePhotos" className="flex-1 min-w-0">
                  <span className="block text-sm text-[var(--oc-ink2)]">Хүлээн авалтын зураг (хамгийн багадаа)</span>
                  <span className="block text-xs text-[var(--oc-muted3)] mt-0.5">0 = заавал биш</span>
                </label>
                <input
                  id="minIntakePhotos"
                  type="number"
                  min={0}
                  max={INTAKE_PHOTOS_REQUIRED_MAX}
                  value={s.minIntakePhotos}
                  onChange={(e) => set("minIntakePhotos", Number(e.target.value))}
                  className={`auth-input !w-20 text-right font-plex-mono ${fe.minIntakePhotos ? "border-red-500/50" : ""}`}
                />
              </div>
              {fe.minIntakePhotos ? <p className="text-xs text-red-400 light:text-red-600">{fe.minIntakePhotos}</p> : null}
            </div>
          </Section>

          <Section title="Хаах" description="«Дууссан» болгохын өмнөх шаардлага.">
            <div className={divided}>
              <SwitchRow
                checked={s.requireDiagnosticsFilled}
                onChange={(v) => set("requireDiagnosticsFilled", v)}
                title="Оношилгоо бүрэн бөглөгдсөн байх"
              />
              <SwitchRow
                checked={s.requireItemsCompleted}
                onChange={(v) => set("requireItemsCompleted", v)}
                title="Бүх ажил дууссан байх"
                description="Унтраавал хаахад дуусаагүй ажил автоматаар дуусна."
              />
              <SwitchRow
                checked={s.allowCloseUnpaid}
                onChange={(v) => set("allowCloseUnpaid", v)}
                title="Төлбөр дутуу хаахыг зөвшөөрөх"
                description={`«${canCloseUnpaidLabel}» эрхтэй ажилтан; үлдэгдэл авлага болно.`}
              />
            </div>
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <Section
            title="Хүлээн авалтын шалгах жагсаалт"
            description="Мөр бүрт Хэвийн / Асуудалтай / Хамаарахгүй сонгоно."
            aside={
              <span className="shrink-0 font-plex-mono text-xs text-[var(--oc-muted3)]">
                {s.intakeChecklist.length}/{CHECKLIST_MAX_ITEMS}
              </span>
            }
          >
            {fe.intakeChecklist ? <p className="mb-2 text-xs text-red-400 light:text-red-600">{fe.intakeChecklist}</p> : null}
            {s.intakeChecklist.length === 0 ? (
              <p className="mb-2 text-sm text-[var(--oc-muted3)]">Жагсаалт хоосон — хүлээн авах үед харагдахгүй.</p>
            ) : (
              <ol className="mb-2 flex flex-col gap-1.5">
                {s.intakeChecklist.map((item, i) => (
                  <li key={item.id} className="group flex items-center gap-1.5">
                    <span className="w-5 shrink-0 text-right font-plex-mono text-[11px] text-[var(--oc-muted3)]">{i + 1}</span>
                    <input
                      type="text"
                      maxLength={CHECKLIST_LABEL_MAX}
                      value={item.label}
                      onChange={(e) => updateItem(i, e.target.value)}
                      placeholder="ж: Тосны түвшин"
                      className="auth-input flex-1 !h-9 !py-1.5 text-sm"
                      aria-label={`Мөр ${i + 1}`}
                    />
                    <IconBtn label="Дээш" onClick={() => moveItem(i, -1)} disabled={i === 0}>↑</IconBtn>
                    <IconBtn label="Доош" onClick={() => moveItem(i, 1)} disabled={i === s.intakeChecklist.length - 1}>↓</IconBtn>
                    <IconBtn label="Устгах" onClick={() => removeItem(i)} danger>×</IconBtn>
                  </li>
                ))}
              </ol>
            )}
            <Btn type="button" variant="ghost" size="sm" onClick={addItem} disabled={s.intakeChecklist.length >= CHECKLIST_MAX_ITEMS}>
              + Мөр нэмэх
            </Btn>
          </Section>

          <Section title="Хэвлэх загвар" description="Засварын хуудас хэвлэхэд.">
            <div className="flex items-center gap-3">
              <span className="flex-1 text-sm text-[var(--oc-ink2)]">Анхдагч хэмжээ</span>
              <div className="w-48">
                <Segmented
                  ariaLabel="Анхдагч хэмжээ"
                  value={s.printFormat}
                  onChange={(v) => set("printFormat", v)}
                  options={[
                    { value: "a4", label: "A4" },
                    { value: "80mm", label: "80мм чек" },
                  ]}
                />
              </div>
            </div>
            {fe.printFormat ? <p className="mt-1 text-xs text-red-400 light:text-red-600">{fe.printFormat}</p> : null}
            <div className="mt-3 grid gap-3">
              <Field label="Толгойн тэмдэглэл" htmlFor="printHeaderNote" error={fe.printHeaderNote} hint={`Гарчгийн доор · ≤${PRINT_HEADER_NOTE_MAX}`}>
                <textarea
                  id="printHeaderNote"
                  rows={2}
                  maxLength={PRINT_HEADER_NOTE_MAX}
                  value={s.printHeaderNote ?? ""}
                  onChange={(e) => set("printHeaderNote", e.target.value)}
                  className="auth-input"
                  placeholder="ж: Ажлын цаг 09:00–19:00 · Утас 7700-0000"
                />
              </Field>
              <Field label="Доод тэмдэглэл (нөхцөл, баталгаа)" htmlFor="printFooterNote" error={fe.printFooterNote} hint={`≤${PRINT_FOOTER_NOTE_MAX}`}>
                <textarea
                  id="printFooterNote"
                  rows={3}
                  maxLength={PRINT_FOOTER_NOTE_MAX}
                  value={s.printFooterNote ?? ""}
                  onChange={(e) => set("printFooterNote", e.target.value)}
                  className="auth-input"
                  placeholder="ж: Хийгдсэн ажилд 30 хоногийн баталгаа олгоно. Сэлбэг буцаалтгүй."
                />
              </Field>
            </div>
            <div className={`mt-3 border-t border-[var(--oc-line2)] pt-2.5 ${divided}`}>
              <SwitchRow checked={s.printSignatureLines} onChange={(v) => set("printSignatureLines", v)} title="Гарын үсгийн мөр" description="«Хүлээлгэн өгсөн / Хүлээн авсан»" />
              <SwitchRow checked={s.printShowChecklist} onChange={(v) => set("printShowChecklist", v)} title="Шалгах жагсаалтыг хэвлэх" />
            </div>
          </Section>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 flex items-center gap-3 py-3 -mb-1 border-t border-[var(--oc-line2)] bg-[var(--oc-carbon)]/95 backdrop-blur-md">
        <span className="text-xs text-[var(--oc-muted3)] flex-1">{dirty ? "Хадгалагдаагүй өөрчлөлт байна" : ""}</span>
        <Btn type="submit" disabled={pending}>
          {pending ? "..." : "Хадгалах"}
        </Btn>
      </div>
    </form>
  );
}

function IconBtn({
  label,
  onClick,
  disabled = false,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-md text-sm transition-colors disabled:opacity-30 ${
        danger
          ? "text-[var(--oc-muted3)] hover:bg-red-500/10 hover:text-red-400 light:hover:text-red-600"
          : "text-[var(--oc-muted2)] hover:bg-[var(--oc-panel2)] hover:text-[var(--oc-ink)]"
      }`}
    >
      {children}
    </button>
  );
}
