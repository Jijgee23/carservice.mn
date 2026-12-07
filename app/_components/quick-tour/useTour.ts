"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type RefObject } from "react";
import type { TourController, TourStep, TourTarget } from "./types";

export const TourContext = createContext<TourController | null>(null);

/** `<QuickTour>`-ийн дотор (children) байгаа компонентод tour-ыг удирдах. */
export function useTour(): TourController {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour() нь <QuickTour> дотор байх ёстой.");
  return ctx;
}

// ── Persistence ────────────────────────────────────────────────────────────

export const tourStorageKey = (tourId: string, version: number) => `tour:${tourId}:v${version}:done`;

export function isTourDone(tourId: string, version = 1): boolean {
  try {
    return window.localStorage.getItem(tourStorageKey(tourId, version)) === "1";
  } catch {
    return false;
  }
}

function markTourDone(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* private mode / quota — дахин гарахаас өөр хор хөнөөлгүй */
  }
}

/** "Replay tour" — дараагийн ачааллаар дахин автоматаар гаргах бол. */
export function resetTour(tourId: string, version = 1) {
  try {
    window.localStorage.removeItem(tourStorageKey(tourId, version));
  } catch {
    /* noop */
  }
}

// ── Target resolution ─────────────────────────────────────────────────────

/** Target-ийн DOM элемент — олдохгүй эсвэл харагдахгүй (display:none) бол null. */
export function resolveTarget(target: TourTarget): HTMLElement | null {
  if (!target) return null;
  let el: HTMLElement | null = null;
  if (typeof target === "string") {
    try {
      el = document.querySelector<HTMLElement>(target);
    } catch {
      el = null; // буруу selector — crash хийхгүй
    }
  } else {
    el = (target as RefObject<HTMLElement | null>).current;
  }
  return el && el.getClientRects().length > 0 ? el : null;
}

const isStepAvailable = (s: TourStep) => !s.target || resolveTarget(s.target) !== null;

// ── State machine ─────────────────────────────────────────────────────────

type State = { open: boolean; index: number; active: TourStep[] };

export type UseTourOptions = {
  /** Тогтвортой (module-level эсвэл useMemo) массив байх ёстой. */
  steps: TourStep[];
  tourId: string;
  version?: number;
  /** Дуусгаагүй хэрэглэгчид нэг удаа автоматаар гаргана (default true). `open` өгвөл үл тооцно. */
  autoStart?: boolean;
  /** Controlled горим. */
  open?: boolean;
  onFinish?: () => void;
  onSkip?: () => void;
};

export function useTourController({
  steps,
  tourId,
  version = 1,
  autoStart = true,
  open,
  onFinish,
  onSkip,
}: UseTourOptions): TourController {
  const storageKey = tourStorageKey(tourId, version);
  const [state, setState] = useState<State>({ open: false, index: 0, active: [] });
  const callbacks = useRef({ onFinish, onSkip });
  useEffect(() => {
    callbacks.current = { onFinish, onSkip };
  });

  const start = useCallback(
    (fromId?: string) => {
      // DOM-д байхгүй target-тэй алхмыг эхлэхдээ хасна — dots/тоолол үнэн байна.
      const active = steps.filter(isStepAvailable);
      if (active.length === 0) return;
      const at = fromId ? active.findIndex((s) => s.id === fromId) : 0;
      setState({ open: true, index: Math.max(0, at), active });
    },
    [steps],
  );

  const close = useCallback(
    (reason: "finish" | "skip") => {
      setState((s) => (s.open ? { ...s, open: false } : s));
      markTourDone(storageKey);
      (reason === "finish" ? callbacks.current.onFinish : callbacks.current.onSkip)?.();
    },
    [storageKey],
  );

  const finish = useCallback(() => close("finish"), [close]);
  const skip = useCallback(() => close("skip"), [close]);

  const next = useCallback(() => {
    if (!state.open) return;
    // Явцын дунд алга болсон target-ийг алгасна.
    for (let j = state.index + 1; j < state.active.length; j++) {
      if (isStepAvailable(state.active[j])) {
        setState({ ...state, index: j });
        return;
      }
    }
    close("finish");
  }, [state, close]);

  const back = useCallback(() => {
    if (!state.open) return;
    for (let j = state.index - 1; j >= 0; j--) {
      if (isStepAvailable(state.active[j])) {
        setState({ ...state, index: j });
        return;
      }
    }
  }, [state]);

  const goTo = useCallback(
    (id: string) => {
      const j = state.active.findIndex((s) => s.id === id);
      if (j >= 0) setState({ ...state, open: true, index: j });
      else start(id);
    },
    [state, start],
  );

  // Controlled `open`.
  useEffect(() => {
    if (open === undefined) return;
    const raf = requestAnimationFrame(() => {
      if (open) start();
      else setState((s) => (s.open ? { ...s, open: false } : s));
    });
    return () => cancelAnimationFrame(raf);
  }, [open, start]);

  // Анх удаа — нэг удаа автоматаар. Хуудас тогтворжих хүртэл бага зэрэг хүлээнэ.
  useEffect(() => {
    if (!autoStart || open !== undefined) return;
    if (isTourDone(tourId, version)) return;
    const t = window.setTimeout(() => start(), 600);
    return () => window.clearTimeout(t);
  }, [autoStart, open, tourId, version, start]);

  const step = state.open ? (state.active[state.index] ?? null) : null;
  return {
    isOpen: state.open && step !== null,
    steps: state.active,
    step,
    currentIndex: state.index,
    total: state.active.length,
    start,
    next,
    back,
    goTo,
    finish,
    skip,
  };
}

// ── Keyboard + focus trap ─────────────────────────────────────────────────

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** `→`/`Enter` = Next, `←` = Back, `Esc` = Skip; Tab нь карт дотор эргэлдэнэ. */
export function useTourKeyboard(ctrl: TourController, cardRef: RefObject<HTMLElement | null>) {
  const { isOpen, step, currentIndex, total, next, back, skip } = ctrl;
  useEffect(() => {
    if (!isOpen || !step) return;
    const isLast = currentIndex === total - 1;
    const onKey = (e: KeyboardEvent) => {
      const card = cardRef.current;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (e.key === "Escape") {
        e.preventDefault();
        skip();
        return;
      }
      if (e.key === "Tab" && card) {
        const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const inside = t !== null && card.contains(t);
        if (!inside || (e.shiftKey && t === first) || (!e.shiftKey && t === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
        return;
      }
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      // Сүүлийн алхмын custom action-ыг гарын товчоор санамсаргүй ажиллуулахгүй.
      const nextBlocked = isLast && Boolean(step.actions?.length);
      if (e.key === "ArrowRight" && !nextBlocked) {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        back();
      } else if (e.key === "Enter" && !nextBlocked && !(t && t.closest("button, a, [role='button']"))) {
        e.preventDefault();
        next();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [isOpen, step, currentIndex, total, next, back, skip, cardRef]);
}
