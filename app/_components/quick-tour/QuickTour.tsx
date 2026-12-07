"use client";

import "./quick-tour.css";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { computeCardPosition, inflateRect, sameRect, type CardPosition } from "./position";
import { Spotlight } from "./Spotlight";
import { TourCard } from "./TourCard";
import type { Rect, TourController, TourLabels, TourStep } from "./types";
import { resolveTarget, TourContext, useTour, useTourController, useTourKeyboard, type UseTourOptions } from "./useTour";

export const DEFAULT_TOUR_LABELS: TourLabels = {
  badge: "Заавар",
  next: "Дараах",
  back: "Буцах",
  skip: "Алгасах",
  done: "Дуусгах",
  close: "Зааврыг хаах",
  replay: "Заавар",
  progress: (step, total) => `Алхам ${step} / ${total}`,
};

/**
 * Дахин ашиглагдах product tour. Алхмуудыг config-оор өгнө; target-ыг `data-tour="..."` selector эсвэл ref-ээр олно.
 *
 *   <QuickTour tourId="order-detail" steps={STEPS} onFinish={…} />
 *
 * Байрласан газартаа «Заавар» (дахин үзэх) товчийг автоматаар харуулна (`replayButton={false}` бол
 * нуугдана; өөрийн товч хийх бол children дотор `useTour().start()` дуудна).
 *
 * Дуусгасан/алгассан төлөв localStorage `tour:<id>:v<version>:done`-д; version өсгөвөл дахин гарна.
 */
export function QuickTour({
  labels,
  portalTarget,
  replayButton = true,
  children,
  ...options
}: UseTourOptions & {
  labels?: Partial<TourLabels>;
  /** Portal хийх элементийн selector (default `body`). Theme token/фонт тодорхой wrapper дээр
   *  (жишээ нь dashboard-ын `.landing-ops`) тодорхойлогдсон бол тэр wrapper-ийг өгнө. */
  portalTarget?: string;
  /** «Заавар» (дахин үзэх) товчийг харуулах эсэх (default: true). */
  replayButton?: boolean;
  children?: ReactNode;
}) {
  const ctrl = useTourController(options);
  const merged = useMemo(() => ({ ...DEFAULT_TOUR_LABELS, ...labels }), [labels]);
  return (
    <TourContext.Provider value={ctrl}>
      {replayButton ? <TourReplayButton label={merged.replay} /> : null}
      {children}
      {ctrl.isOpen && ctrl.step ? <TourLayer ctrl={ctrl} step={ctrl.step} labels={merged} portalTarget={portalTarget} /> : null}
    </TourContext.Provider>
  );
}

/** Tour-ыг эхнээс нь дахин эхлүүлэх товч. QuickTour дотор (context-тэй) байх ёстой. */
export function TourReplayButton({ label = DEFAULT_TOUR_LABELS.replay, className }: { label?: string; className?: string }) {
  const { start, isOpen } = useTour();
  return (
    <button
      type="button"
      onClick={() => start()}
      disabled={isOpen}
      aria-haspopup="dialog"
      title="Зааврыг дахин үзэх"
      className={
        className ??
        "qt-replay inline-flex items-center gap-1.5 rounded-lg border border-[var(--oc-line)] px-3 py-1.5 text-sm text-[var(--oc-ink2)] transition-colors hover:border-[var(--oc-line2)] hover:text-[var(--oc-ink)] disabled:opacity-60"
      }
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5z" />
      </svg>
      {label}
    </button>
  );
}

type Layout = { hole: Rect | null; radius: number; pos: CardPosition | null };

function sameLayout(a: Layout, b: Layout) {
  return (
    sameRect(a.hole, b.hole) &&
    a.radius === b.radius &&
    a.pos?.top === b.pos?.top &&
    a.pos?.left === b.pos?.left
  );
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function TourLayer({
  ctrl,
  step,
  labels,
  portalTarget,
}: {
  ctrl: TourController;
  step: TourStep;
  labels: TourLabels;
  portalTarget?: string;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const lastPosStep = useRef<string | null>(null);
  const [layout, setLayout] = useState<Layout>({ hole: null, radius: 0, pos: null });
  const uid = useId();
  const titleId = `${uid}-title`;
  const bodyId = `${uid}-body`;
  const padding = step.padding ?? 8;

  useTourKeyboard(ctrl, cardRef);

  // Target-ийг олж, шаардлагатай бол scroll хийгээд, spotlight + картыг байрлуулна.
  // resize / scroll / target ба картын хэмжээ өөрчлөгдөхөд rAF-аар throttle хийж дахин тооцно.
  useEffect(() => {
    const el = resolveTarget(step.target);
    let raf = 0;

    const measure = () => {
      raf = 0;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // Явцын дунд target DOM-оос алга болбол — төвд харуулна (crash хийхгүй).
      const alive = el && el.isConnected && el.getClientRects().length > 0 ? el : null;
      let hole: Rect | null = null;
      let radius = 0;
      if (alive) {
        const r = alive.getBoundingClientRect();
        hole = inflateRect({ top: r.top, left: r.left, width: r.width, height: r.height }, padding);
        radius = (parseFloat(getComputedStyle(alive).borderTopLeftRadius) || 0) + padding;
      }
      const card = cardRef.current;
      const pos = card
        ? computeCardPosition({
            target: hole,
            card: { width: card.offsetWidth, height: card.offsetHeight },
            viewport: { width: vw, height: vh },
            placement: step.placement ?? "auto",
          })
        : null;
      const next: Layout = { hole, radius, pos };
      setLayout((prev) => (sameLayout(prev, next) ? prev : next));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };

    if (el) {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (r.top < 0 || r.bottom > vh || r.left < 0 || r.right > window.innerWidth) {
        el.scrollIntoView({
          block: r.height > vh * 0.7 ? "start" : "center",
          inline: "nearest",
          behavior: reducedMotion() ? "auto" : "smooth",
        });
      }
    }
    schedule();

    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    const ro = new ResizeObserver(schedule);
    if (el) ro.observe(el);
    if (cardRef.current) ro.observe(cardRef.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, { capture: true });
      ro.disconnect();
    };
  }, [step, padding]);

  // Картын байрлалыг DOM-д шууд бичнэ: алхам солигдоход л гулсана (~300ms), scroll үед шууд дагана.
  useLayoutEffect(() => {
    const card = cardRef.current;
    const pos = layout.pos;
    if (!card || !pos) return;
    const glide = lastPosStep.current !== null && lastPosStep.current !== step.id && !reducedMotion();
    lastPosStep.current = step.id;
    card.style.transition = glide ? "top .3s ease-out, left .3s ease-out, opacity .2s ease-out" : "opacity .2s ease-out";
    card.style.top = `${pos.top}px`;
    card.style.left = `${pos.left}px`;
    card.style.opacity = "1";
  }, [layout.pos, step.id]);

  // Нээгдэх/алхам солигдоход фокус primary товч руу; хаагдахад өмнөх фокус руу буцна.
  // (Дараалал чухал: эхлээд өмнөх фокусыг барьж аваад, дараа нь primary руу шилжүүлнэ.)
  useEffect(() => {
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => prev?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true });
  }, [step.id]);

  const controls = { next: ctrl.next, back: ctrl.back, goTo: ctrl.goTo, finish: ctrl.finish, skip: ctrl.skip };

  return createPortal(
    <div className="qt-root">
      <Spotlight
        rect={layout.hole}
        radius={layout.radius}
        stepKey={step.id}
        blockTarget={!step.allowTargetInteraction}
      />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="qt-card"
      >
        <TourCard
          key={step.id}
          step={step}
          index={ctrl.currentIndex}
          total={ctrl.total}
          labels={labels}
          controls={controls}
          titleId={titleId}
          bodyId={bodyId}
          primaryRef={primaryRef}
        />
        <p className="sr-only" aria-live="polite">
          {labels.progress(ctrl.currentIndex + 1, ctrl.total)}
        </p>
      </div>
    </div>,
    (portalTarget ? document.querySelector<HTMLElement>(portalTarget) : null) ?? document.body,
  );
}

export { useTour, resetTour, isTourDone } from "./useTour";
export type { TourStep, TourAction, TourLabels, TourPlacement, TourController } from "./types";
