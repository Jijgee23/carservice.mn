"use client";

import { useId, useRef, type ReactNode } from "react";
import { TabList, TabPanel, useHashTabs } from "@/app/_components/tabs";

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
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const { active, select } = useHashTabs(
    tabs.map((t) => t.id),
    defaultTab ?? tabs[0]?.id ?? "",
    rootRef,
  );

  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-4">
      <TabList uid={uid} tabs={tabs} active={active} onSelect={select} label="Засварын хуудасны хэсгүүд" />
      {tabs.map((t) => (
        <TabPanel key={t.id} uid={uid} id={t.id} active={active}>
          {t.content}
        </TabPanel>
      ))}
    </div>
  );
}
