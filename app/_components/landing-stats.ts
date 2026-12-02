import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { setBypassContext } from "@/lib/tenant-context";
import { PUBLIC_TENANT_WHERE } from "@/lib/tenant-visibility";

/* Нүүр хуудасны (Hero pill + Stats) тоонууд — бодит DB-ээс. Өмнө нь
   «100+ / 5,000+ / 4.9★» hardcode байсан (UI/UX аудит A-06). Landing ISR
   (revalidate 3600) тул цагт нэг удаа тооцогдоно; `cache` нь нэг render-т
   Hero, Stats хоёр хуваалцах. */

/** Дундаж үнэлгээг үүнээс цөөн үнэлгээтэй үед харуулахгүй (хэт цөөн түүвэр). */
export const MIN_REVIEWS_FOR_RATING = 10;

export type LandingStats = {
  tenants: number;
  ordersLast30d: number;
  makes: number;
  rating: number | null;
  reviewCount: number;
};

export const getLandingStats = cache(async (): Promise<LandingStats> => {
  // RLS: bypass-ийг await-аас ӨМНӨ тавина (AsyncLocalStorage).
  setBypassContext();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [tenants, ordersLast30d, makeRows, reviews] = await Promise.all([
    prisma.tenant.count({ where: PUBLIC_TENANT_WHERE }),
    prisma.serviceOrder.count({
      where: { createdAt: { gte: since }, tenant: PUBLIC_TENANT_WHERE },
    }),
    prisma.vehicle.findMany({ distinct: ["make"], select: { make: true } }),
    prisma.review.aggregate({
      where: { hidden: false, tenant: PUBLIC_TENANT_WHERE },
      _avg: { rating: true },
      _count: { _all: true },
    }),
  ]);
  const makes = new Set(
    makeRows.map((r) => r.make.trim().toLowerCase()).filter(Boolean),
  ).size;
  const reviewCount = reviews._count._all;
  return {
    tenants,
    ordersLast30d,
    makes,
    rating: reviewCount >= MIN_REVIEWS_FOR_RATING ? reviews._avg.rating : null,
    reviewCount,
  };
});

/** 5000 → «5,000» (locale-аас хамааралгүй, server/client ижил). */
export function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
