"use client";

import type { ReactNode, Ref } from "react";
import type { TourAction, TourControls, TourLabels, TourStep } from "./types";

const BTN =
  "qt-btn inline-flex min-h-9 items-center justify-center gap-1 rounded-[10px] px-3.5 text-sm font-semibold [@media(pointer:coarse)]:min-h-11";

function runAction(action: TourAction, controls: TourControls) {
  if (typeof action.onClick === "function") action.onClick(controls);
  else controls[action.onClick]();
}

/** Badge, гарчиг, тайлбар, progress dots, товчнууд. Байрлал/фокусыг QuickTour удирдана. */
export function TourCard({
  step,
  index,
  total,
  labels,
  controls,
  titleId,
  bodyId,
  primaryRef,
}: {
  step: TourStep;
  index: number;
  total: number;
  labels: TourLabels;
  controls: TourControls;
  titleId: string;
  bodyId: string;
  primaryRef: Ref<HTMLButtonElement>;
}) {
  const isFirst = index === 0;
  const isLast = index === total - 1;

  let buttons: ReactNode;
  if (step.actions?.length) {
    const primaryAt = step.actions.findIndex((a) => (a.variant ?? "primary") === "primary");
    buttons = step.actions.map((a, i) => (
      <button
        key={a.label}
        type="button"
        ref={i === primaryAt ? primaryRef : undefined}
        onClick={() => runAction(a, controls)}
        className={`${BTN} ${(a.variant ?? "primary") === "primary" ? "qt-btn-primary" : "qt-btn-secondary"}`}
      >
        {a.label}
      </button>
    ));
  } else {
    buttons = (
      <>
        {isFirst ? (
          total > 1 ? (
            <button type="button" onClick={controls.skip} className={`${BTN} qt-btn-secondary`}>
              {labels.skip}
            </button>
          ) : null
        ) : (
          <button type="button" onClick={controls.back} className={`${BTN} qt-btn-secondary`}>
            <span aria-hidden="true">←</span> {labels.back}
          </button>
        )}
        <button type="button" ref={primaryRef} onClick={controls.next} className={`${BTN} qt-btn-primary`}>
          {isLast ? (
            labels.done
          ) : (
            <>
              {labels.next} <span aria-hidden="true">→</span>
            </>
          )}
        </button>
      </>
    );
  }

  return (
    <div className="qt-step-in">
      <div className="flex items-center justify-between gap-3">
        <span className="qt-badge inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="m15.5 8.5-2 5-5 2 2-5z" />
          </svg>
          {labels.badge}
        </span>
        <button
          type="button"
          onClick={controls.skip}
          aria-label={labels.close}
          className="qt-close -mr-1 grid h-8 w-8 place-items-center rounded-full [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <h2 id={titleId} className="qt-title mt-3 text-lg font-bold leading-snug">
        {step.title}
      </h2>
      <div id={bodyId} className="qt-muted mt-1.5 text-sm leading-normal">
        {step.body}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`qt-dot ${i === index ? "qt-dot-active" : ""}`} />
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">{buttons}</div>
      </div>
    </div>
  );
}
