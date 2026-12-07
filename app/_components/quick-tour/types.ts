import type { ReactNode, RefObject } from "react";

/** Картын байрлал. `auto` — багтах талыг өөрөө сонгоно; бусад нь багтахгүй бол эсрэг тал руу flip хийнэ. */
export type TourPlacement =
  | "auto"
  | "top"
  | "top-start"
  | "top-end"
  | "bottom"
  | "bottom-start"
  | "bottom-end"
  | "left"
  | "left-start"
  | "left-end"
  | "right"
  | "right-start"
  | "right-end";

/** Алхмын target: CSS selector (`[data-tour="..."]`), ref, эсвэл `null` (төвд, spotlight-гүй). */
export type TourTarget = string | RefObject<HTMLElement | null> | null;

export type TourControls = {
  next: () => void;
  back: () => void;
  goTo: (id: string) => void;
  finish: () => void;
  skip: () => void;
};

export type TourAction = {
  label: string;
  variant?: "primary" | "secondary";
  onClick: "next" | "back" | "finish" | "skip" | ((controls: TourControls) => void);
};

export type TourStep = {
  id: string;
  target: TourTarget;
  title: string;
  body: ReactNode;
  placement?: TourPlacement;
  /** Тодруулсан элемент дээр дарж болох эсэх (default: false — ард байгаа апп бүхэлдээ хаалттай). */
  allowTargetInteraction?: boolean;
  /** Target-аас spotlight хүртэлх зай, px (default 8). */
  padding?: number;
  /** Өгвөл доод мөрийн стандарт товчнуудын оронд эдгээрийг харуулна. */
  actions?: TourAction[];
};

export type TourLabels = {
  badge: string;
  next: string;
  back: string;
  skip: string;
  done: string;
  close: string;
  /** Tour-ыг дахин эхлүүлэх товчны текст. */
  replay: string;
  progress: (step: number, total: number) => string;
};

export type TourController = TourControls & {
  isOpen: boolean;
  /** Эхлэх үед DOM-д олдсон алхмууд (target нь байхгүй алхмыг алгасна). */
  steps: TourStep[];
  step: TourStep | null;
  currentIndex: number;
  total: number;
  start: (fromId?: string) => void;
};

export type Rect = { top: number; left: number; width: number; height: number };
export type Size = { width: number; height: number };
