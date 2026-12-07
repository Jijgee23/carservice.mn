"use client";

import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/app/_components/modal";
import { formatMileageKm } from "@/lib/orders/order-intake";
import { CHECKLIST_STATUS_LABEL, type ChecklistAnswer } from "@/lib/orders/order-settings";

// QA #14: хүлээн авах бүртгэл — захиалга үүсгэх үед бичигдсэн, зөвхөн унших.
// Timeline дотор нягт хураангуй (chip, pill, жижиг зураг) + modal-д бүрэн харагдана.

type Props = {
  notes: string | null;
  photos: { id: string; path: string }[];
  signaturePath: string | null;
  mileageKm: number | null;
  /** Шалгах жагсаалтын snapshot (нээх үед). */
  checklist?: ChecklistAnswer[];
  // Огноог server дээр UB цагаар форматлана (hydration зөрөхгүй).
  recordedAtLabel: string | null;
  recordedBy: string | null;
};

const CHECK_PILL: Record<ChecklistAnswer["status"], { pill: string; dot: string }> = {
  OK: { pill: "bg-[var(--oc-ok)]/12 text-[var(--oc-ink2)]", dot: "bg-[var(--oc-ok)]" },
  ISSUE: { pill: "bg-[var(--oc-accent)]/12 text-[var(--oc-accent-text)] font-medium", dot: "bg-[var(--oc-accent)]" },
  NA: { pill: "bg-[var(--oc-panel2)] text-[var(--oc-muted3)]", dot: "bg-[var(--oc-muted4)]" },
};

// Timeline-ийн мөрөнд хэт урт болохгүйн тулд эхний хэдэн зүйлийг л харуулна.
const CHECK_PREVIEW = 6;
const PHOTO_PREVIEW = 5;

function LockIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

const CHIP = "inline-flex h-6 items-center gap-1.5 rounded-md border border-[var(--oc-line)] bg-[var(--oc-panel)] px-2 text-xs text-[var(--oc-ink2)]";

export function IntakeRecord({ notes, photos, signaturePath, mileageKm, checklist = [], recordedAtLabel, recordedBy }: Props) {
  const [open, setOpen] = useState(false);
  const [startPhoto, setStartPhoto] = useState<number | null>(null);
  const close = useCallback(() => setOpen(false), []);

  if (!recordedAtLabel) {
    return <p className="text-sm text-[var(--oc-muted3)]">Хүлээн авах бүртгэл хийгээгүй.</p>;
  }

  function openAt(photo: number | null) {
    setStartPhoto(photo);
    setOpen(true);
  }

  const issues = checklist.filter((c) => c.status === "ISSUE").length;
  // Асуудалтайг эхэнд нь гаргана (хамгийн чухал мэдээлэл).
  const checkPreview = [...checklist]
    .sort((x, y) => Number(y.status === "ISSUE") - Number(x.status === "ISSUE"))
    .slice(0, CHECK_PREVIEW);
  const hasAny = mileageKm !== null || notes || photos.length > 0 || signaturePath || checklist.length > 0;

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {mileageKm !== null ? (
            <span className={CHIP}>
              <span className="text-[var(--oc-muted3)]">Гүйлт</span>
              <span className="font-plex-mono text-[var(--oc-ink)]">{formatMileageKm(mileageKm)}</span>
            </span>
          ) : null}
          {recordedBy ? (
            <span className={CHIP}>
              <span className="text-[var(--oc-muted3)]">Бүртгэсэн</span>
              <span className="text-[var(--oc-ink)]">{recordedBy}</span>
            </span>
          ) : null}
          {checklist.length > 0 ? (
            <span className={CHIP}>
              <span className="text-[var(--oc-muted3)]">Шалгалт</span>
              <span className="font-plex-mono text-[var(--oc-ink)]">{checklist.length}</span>
              {issues > 0 ? (
                <span className="font-medium text-[var(--oc-accent-text)]">· {issues} асуудал</span>
              ) : null}
            </span>
          ) : null}
          <span className="inline-flex h-6 items-center gap-1 px-1 text-[11px] text-[var(--oc-muted3)]" title="Үүсгэсний дараа засагдахгүй">
            <LockIcon size={11} />
            Засагдахгүй
          </span>
        </div>

        {checkPreview.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Шалгах жагсаалт">
            {checkPreview.map((c, i) => (
              <li
                key={i}
                title={c.note ? `${CHECKLIST_STATUS_LABEL[c.status]} — ${c.note}` : CHECKLIST_STATUS_LABEL[c.status]}
                className={`inline-flex h-6 max-w-full items-center gap-1.5 rounded-full px-2.5 text-xs ${CHECK_PILL[c.status].pill}`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${CHECK_PILL[c.status].dot}`} />
                <span className="truncate">{c.label}</span>
                <span className="sr-only">: {CHECKLIST_STATUS_LABEL[c.status]}</span>
              </li>
            ))}
            {checklist.length > CHECK_PREVIEW ? (
              <li className="inline-flex h-6 items-center px-1 text-xs text-[var(--oc-muted3)]">
                +{checklist.length - CHECK_PREVIEW}
              </li>
            ) : null}
          </ul>
        ) : null}

        {photos.length > 0 || signaturePath ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {photos.slice(0, PHOTO_PREVIEW).map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openAt(i)}
                aria-label={`Зураг ${i + 1} томруулах`}
                className="relative block h-12 w-16 overflow-hidden rounded-lg border border-[var(--oc-line)] bg-[var(--oc-panel2)] hover:opacity-90"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- /uploads нь runtime файл */}
                <img src={p.path} alt={`Хүлээн авах зураг ${i + 1}`} className="h-full w-full object-cover" />
                {i === PHOTO_PREVIEW - 1 && photos.length > PHOTO_PREVIEW ? (
                  <span className="absolute inset-0 grid place-items-center bg-black/55 font-plex-mono text-xs font-semibold text-white">
                    +{photos.length - PHOTO_PREVIEW}
                  </span>
                ) : null}
              </button>
            ))}
            {signaturePath ? (
              <button
                type="button"
                onClick={() => openAt(null)}
                aria-label="Гарын үсэг харах"
                title="Үйлчлүүлэгчийн гарын үсэг"
                className="block h-12 w-16 overflow-hidden rounded-lg border border-[var(--oc-line)] bg-[#fff] p-1 hover:opacity-90"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- /uploads нь runtime файл */}
                <img src={signaturePath} alt="Үйлчлүүлэгчийн гарын үсэг" className="h-full w-full object-contain" />
              </button>
            ) : null}
          </div>
        ) : null}

        {notes ? (
          <p className="line-clamp-3 whitespace-pre-wrap rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2 text-sm leading-relaxed text-[var(--oc-ink2)]">
            {notes}
          </p>
        ) : null}

        {hasAny ? (
          <button
            type="button"
            onClick={() => openAt(null)}
            className="inline-flex items-center gap-1 self-start text-xs font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]"
          >
            Дэлгэрэнгүй харах
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        ) : (
          <p className="text-xs text-[var(--oc-muted3)]">Нэмэлт мэдээлэл бүртгээгүй.</p>
        )}
      </div>

      <Modal open={open} onClose={close} title="Хүлээн авах" widthClassName="max-w-3xl">
        <IntakeDetails
          notes={notes}
          photos={photos}
          signaturePath={signaturePath}
          mileageKm={mileageKm}
          checklist={checklist}
          recordedAtLabel={recordedAtLabel}
          recordedBy={recordedBy}
          initialPhoto={startPhoto}
        />
      </Modal>
    </>
  );
}

function IntakeDetails({
  notes,
  photos,
  signaturePath,
  mileageKm,
  checklist = [],
  recordedAtLabel,
  recordedBy,
  initialPhoto = null,
}: Props & { initialPhoto?: number | null }) {
  const [viewing, setViewing] = useState<number | null>(initialPhoto);

  // Томруулсан зураг дээр ←/→ товчоор шилжинэ.
  useEffect(() => {
    if (viewing === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") setViewing((i) => (i === null ? i : (i + 1) % photos.length));
      if (e.key === "ArrowLeft") setViewing((i) => (i === null ? i : (i - 1 + photos.length) % photos.length));
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [viewing, photos.length]);

  if (viewing !== null && photos[viewing]) {
    const photo = photos[viewing];
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs text-[var(--oc-muted2)]">
          <button type="button" onClick={() => setViewing(null)} className="underline">
            ← Бүх зураг
          </button>
          <span>
            {viewing + 1}/{photos.length}
          </span>
        </div>
        <div className="relative flex items-center justify-center rounded-[10px] bg-black/40">
          {/* eslint-disable-next-line @next/next/no-img-element -- /uploads нь runtime файл */}
          <img src={photo.path} alt={`Хүлээн авах зураг ${viewing + 1}`} className="max-h-[65vh] w-auto object-contain" />
          {photos.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() => setViewing((viewing - 1 + photos.length) % photos.length)}
                aria-label="Өмнөх зураг"
                className="absolute left-2 rounded-full bg-black/60 px-3 py-2 text-white hover:bg-black/80"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => setViewing((viewing + 1) % photos.length)}
                aria-label="Дараагийн зураг"
                className="absolute right-2 rounded-full bg-black/60 px-3 py-2 text-white hover:bg-black/80"
              >
                ›
              </button>
            </>
          ) : null}
        </div>
        <a href={photo.path} target="_blank" rel="noreferrer" className="self-end text-xs text-[var(--oc-muted2)] underline">
          Эх зургийг нээх
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2 text-xs text-[var(--oc-muted3)]">
        <span>
          Бүртгэсэн: <strong className="font-semibold text-[var(--oc-ink)]">{recordedBy ?? "—"}</strong>
        </span>
        <span className="font-plex-mono">{recordedAtLabel}</span>
        <span className="inline-flex items-center gap-1">
          <LockIcon />
          Үүсгэсний дараа засагдахгүй
        </span>
      </div>

      {mileageKm !== null ? (
        <p className="text-sm text-[var(--oc-ink2)]">
          Гүйлт: <span className="font-plex-mono text-[var(--oc-ink)]">{formatMileageKm(mileageKm)}</span>
        </p>
      ) : null}

      {checklist.length > 0 ? (
        <section>
          <h3 className="mb-1.5 font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">Шалгах жагсаалт</h3>
          <ul className="divide-y divide-[var(--oc-line2)] rounded-[10px] border border-[var(--oc-line)]">
            {checklist.map((c, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 text-sm">
                <span className="text-[var(--oc-ink)]">{c.label}</span>
                <span className="text-right">
                  <span className={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs ${CHECK_PILL[c.status].pill}`}>
                    <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${CHECK_PILL[c.status].dot}`} />
                    {CHECKLIST_STATUS_LABEL[c.status]}
                  </span>
                  {c.note ? <span className="mt-0.5 block text-xs text-[var(--oc-muted3)]">{c.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="mb-1.5 font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">Тэмдэглэл</h3>
        {notes ? (
          <p className="whitespace-pre-wrap rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2 text-sm leading-relaxed text-[var(--oc-ink2)]">{notes}</p>
        ) : (
          <p className="text-sm text-[var(--oc-muted3)]">—</p>
        )}
      </section>

      <section>
        <h3 className="mb-1.5 font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">Зураг ({photos.length})</h3>
        {photos.length > 0 ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setViewing(i)}
                aria-label={`Зураг ${i + 1} томруулах`}
                className="block overflow-hidden rounded-[10px] border border-[var(--oc-line)] hover:opacity-90"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- /uploads нь runtime файл */}
                <img src={p.path} alt={`Хүлээн авах зураг ${i + 1}`} className="aspect-square w-full object-cover" />
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--oc-muted3)]">—</p>
        )}
      </section>

      <section>
        <h3 className="mb-1.5 font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">Үйлчлүүлэгчийн гарын үсэг</h3>
        {signaturePath ? (
          // eslint-disable-next-line @next/next/no-img-element -- /uploads нь runtime файл
          <img
            src={signaturePath}
            alt="Үйлчлүүлэгчийн гарын үсэг"
            className="h-24 rounded-[10px] border border-[var(--oc-line)] bg-[#fff]"
          />
        ) : (
          <p className="text-sm text-[var(--oc-muted3)]">Гарын үсэг аваагүй.</p>
        )}
      </section>
    </div>
  );
}
