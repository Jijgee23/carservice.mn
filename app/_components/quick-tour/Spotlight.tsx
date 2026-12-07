"use client";

import { useEffect, useRef } from "react";
import { roundedRectPath } from "./position";
import type { Rect } from "./types";

const DURATION = 300;
/** Гадна тэгш өнцөгт — viewport-ын хэмжээтэй. (100000px гэх мэт асар том утга backdrop-filter-ийн
 *  layer-ийг GPU texture хязгаараас хэтрүүлж, Chromium blur-ыг бүх зүйл дээр — карт ч, нүх ч — зурдаг.) */
const outerPath = () => `M-2 -2H${window.innerWidth + 2}V${window.innerHeight + 2}H-2Z`;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({
  top: lerp(a.top, b.top, t),
  left: lerp(a.left, b.left, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Бүтэн дэлгэцийн бүдэг + blur давхарга, target дээр rounded "нүх" (clip-path evenodd) + шар хүрээ.
 * Алхам солигдоход нүх шинэ байрлал руу гулсана (~300ms); нэг алхмын доторх scroll/resize-д шууд дагана.
 * React render биш, ref-ээр DOM-д шууд бичнэ (frame бүрт re-render хийхгүй).
 */
export function Spotlight({
  rect,
  radius,
  stepKey,
  blockTarget,
}: {
  /** Нүхний rect (padding орсон), viewport координат. null — нүхгүй. */
  rect: Rect | null;
  radius: number;
  /** Солигдох үед гулсах анимэйшн эхэлнэ. */
  stepKey: string;
  /** true бол тодорсон элемент дээр дарах боломжгүй. */
  blockTarget: boolean;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const anim = useRef({
    cur: null as Rect | null,
    from: null as Rect | null,
    to: null as Rect | null,
    t0: 0,
    raf: 0,
    key: "",
    radius: 0,
    paint: null as ((r: Rect | null) => void) | null,
  });

  useEffect(() => {
    const a = anim.current;
    a.radius = radius;

    const paint = (a.paint = (r: Rect | null) => {
      const overlay = overlayRef.current;
      const ring = ringRef.current;
      if (!overlay || !ring) return;
      if (!r) {
        overlay.style.clipPath = "none";
        ring.style.display = "none";
        return;
      }
      overlay.style.clipPath = `path(evenodd, "${outerPath()} ${roundedRectPath(r, a.radius)}")`;
      ring.style.display = "block";
      ring.style.transform = `translate(${r.left}px, ${r.top}px)`;
      ring.style.width = `${r.width}px`;
      ring.style.height = `${r.height}px`;
      ring.style.borderRadius = `${a.radius}px`;
    });

    const stepChanged = a.key !== stepKey;
    a.key = stepKey;

    if (!rect) {
      cancelAnimationFrame(a.raf);
      a.raf = 0;
      a.cur = a.to = null;
      paint(null);
      return;
    }
    // Эхний удаа, reduced-motion, эсвэл нэг алхмын доторх шинэчлэл (tween явахгүй байхад) — шууд.
    if (!a.cur || reducedMotion() || (!stepChanged && a.raf === 0)) {
      a.cur = a.to = rect;
      paint(rect);
      return;
    }
    if (stepChanged) {
      a.from = a.cur;
      a.t0 = performance.now();
    }
    a.to = rect; // tween явж байхад scroll хийвэл зорилтыг нь л шинэчилнэ
    if (a.raf === 0) {
      const tick = (now: number) => {
        const p = Math.min(1, (now - a.t0) / DURATION);
        a.cur = lerpRect(a.from ?? a.to!, a.to!, easeOut(p));
        paint(a.cur);
        a.raf = p < 1 ? requestAnimationFrame(tick) : 0;
      };
      a.raf = requestAnimationFrame(tick);
    }
  }, [rect, radius, stepKey]);

  // Viewport-ын хэмжээ өөрчлөгдөхөд гадна тэгш өнцөгтийг дахин зурна (rect өөрчлөгдөөгүй ч).
  useEffect(() => {
    const a = anim.current;
    const onResize = () => a.paint?.(a.cur);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(a.raf);
    };
  }, []);

  return (
    <>
      {/* Overlay дээр дарахад юу ч болохгүй — санамсаргүй хаагдахаас сэргийлнэ. */}
      <div ref={overlayRef} className="qt-overlay" aria-hidden="true" />
      <div
        ref={ringRef}
        className="qt-ring"
        aria-hidden="true"
        style={{ pointerEvents: blockTarget ? "auto" : "none", display: "none" }}
      />
    </>
  );
}
