"use client";

import type { ReactNode } from "react";
import { HashTabs } from "@/app/_components/tabs";

export type OrderTab = {
  id: string;
  label: string;
  /** Табын нэрийн хажууд жижиг тоо/шошго (ж: мөрийн тоо, үлдэгдэл). */
  badge?: ReactNode;
  content: ReactNode;
};

/**
 * Засварын хуудасны дэлгэрэнгүйн табууд. Бүх самбар DOM-д үлдэнэ (`hidden`) —
 * табаар солиход маягтын бөглөсөн утга, нээлттэй modal-ийн төлөв алдагдахгүй.
 * URL hash-ийг дагана (харах: useHashTabs).
 */
export function OrderTabs({ tabs, defaultTab }: { tabs: OrderTab[]; defaultTab?: string }) {
  return <HashTabs tabs={tabs} defaultTab={defaultTab} label="Засварын хуудасны хэсгүүд" />;
}
