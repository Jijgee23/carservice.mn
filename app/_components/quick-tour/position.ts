import type { Rect, Size, TourPlacement } from "./types";

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";

export type CardPosition = { top: number; left: number; side: Side | "center" | "sheet" };

const OPPOSITE: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };
const AUTO_ORDER: Side[] = ["bottom", "top", "right", "left"];
/** Үүнээс нарийн дэлгэц дээр карт bottom-sheet маягаар гарна (Tailwind `sm`). */
export const SHEET_BREAKPOINT = 640;

function parse(placement: TourPlacement): { side: Side | "auto"; align: Align } {
  if (placement === "auto") return { side: "auto", align: "center" };
  const [side, align] = placement.split("-") as [Side, Align | undefined];
  return { side, align: align ?? "center" };
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, Math.max(min, max)));

/**
 * Popover картын байрлал (viewport координат, `position: fixed`-д).
 * Хүссэн тал багтахгүй бол эсрэг тал → бусад тал; аль нь ч багтахгүй бол хамгийн их зайтай тал.
 * Эцэст нь ирмэгээс `margin`-аас ойртохгүй clamp хийнэ — карт viewport-оос хэзээ ч гарахгүй.
 */
export function computeCardPosition({
  target,
  card,
  viewport,
  placement = "auto",
  gap = 14,
  margin = 16,
}: {
  target: Rect | null;
  card: Size;
  viewport: Size;
  placement?: TourPlacement;
  gap?: number;
  margin?: number;
}): CardPosition {
  const { width: vw, height: vh } = viewport;
  const { width: cw, height: ch } = card;

  // Mobile: доод (target доод хагаст бол дээд) bottom-sheet.
  if (vw < SHEET_BREAKPOINT) {
    const targetLow = target ? target.top + target.height / 2 > vh * 0.55 : false;
    return {
      side: "sheet",
      left: margin,
      top: targetLow ? margin : Math.max(margin, vh - ch - margin),
    };
  }

  if (!target) {
    return {
      side: "center",
      left: clamp((vw - cw) / 2, margin, vw - cw - margin),
      top: clamp((vh - ch) / 2, margin, vh - ch - margin),
    };
  }

  const t = { ...target, right: target.left + target.width, bottom: target.top + target.height };
  const space: Record<Side, number> = {
    bottom: vh - margin - (t.bottom + gap),
    top: t.top - gap - margin,
    right: vw - margin - (t.right + gap),
    left: t.left - gap - margin,
  };
  const fits = (s: Side) => space[s] >= (s === "top" || s === "bottom" ? ch : cw);

  const { side: wanted, align } = parse(placement);
  const order: Side[] =
    wanted === "auto"
      ? AUTO_ORDER
      : [wanted, OPPOSITE[wanted], ...AUTO_ORDER.filter((s) => s !== wanted && s !== OPPOSITE[wanted])];
  const side =
    order.find(fits) ??
    // Аль нь ч багтахгүй (жишээ нь target нь бараг бүтэн дэлгэц) — босоо тэнхлэгийн хамгийн их зайтай тал.
    (space.bottom >= space.top ? "bottom" : "top");

  let top: number;
  let left: number;
  if (side === "top" || side === "bottom") {
    top = side === "bottom" ? t.bottom + gap : t.top - gap - ch;
    left = align === "start" ? t.left : align === "end" ? t.right - cw : t.left + t.width / 2 - cw / 2;
  } else {
    left = side === "right" ? t.right + gap : t.left - gap - cw;
    top = align === "start" ? t.top : align === "end" ? t.bottom - ch : t.top + t.height / 2 - ch / 2;
  }

  return {
    side,
    left: clamp(left, margin, vw - cw - margin),
    top: clamp(top, margin, vh - ch - margin),
  };
}

export function inflateRect(r: Rect, by: number): Rect {
  return { top: r.top - by, left: r.left - by, width: r.width + by * 2, height: r.height + by * 2 };
}

export function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  );
}

/** Rounded-rect SVG path (clip-path `path(evenodd, …)`-ийн нүхэнд). */
export function roundedRectPath({ left: x, top: y, width: w, height: h }: Rect, radius: number): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  return (
    `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}` +
    `V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}` +
    `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}` +
    `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  );
}
