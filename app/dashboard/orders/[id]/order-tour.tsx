"use client";

import { QuickTour, useTour, type TourStep } from "@/app/_components/quick-tour/QuickTour";

/**
 * Засварын хуудасны дэлгэрэнгүйн «Заавар» — анх орсон ажилтанд нэг удаа автоматаар гарна
 * (localStorage `tour:order-detail:v1:done`), дараа нь толгойн «Заавар» товчоор дахин үзнэ.
 * Target-ууд нь page.tsx-ийн `data-tour="order-*"`; эрх/төлвөөс шалтгаалж DOM-д байхгүй
 * хэсгийн алхам (жишээ нь дууссан хуудсанд «Төлөв», «Мөр нэмэх») автоматаар алгасагдана.
 * Текстийг өөрчлөхөд version-ийг өсгөвөл бүх хэрэглэгчид дахин харагдана.
 */
const ORDER_TOUR_VERSION = 1;

const t = (id: string) => `[data-tour="${id}"]`;

const STEPS: TourStep[] = [
  {
    id: "welcome",
    target: null,
    title: "Засварын хуудастай танилцъя",
    body: "Нэг машины засварын бүх ажил — үйлчилгээ, төлөв, төлбөр — энэ хуудсанд нэг дор байна. Богино танилцуулга; хүссэн үедээ хааж, дараа нь «Заавар» товчоор дахин үзэж болно.",
  },
  {
    id: "badges",
    target: t("order-badges"),
    placement: "bottom-start",
    title: "Төлөв ба төлбөр",
    body: "Гарчгийн хажууд хуудасны төлөв, төлбөрийн байдал өнгөт цэгтэй харагдана; «Дотоод», «Дараа төлбөрт» зэрэг шинж нь хүрээтэй тэмдэг. Баруун талын «Хэвлэх»-ээр үйлчлүүлэгчид өгөх хуудсаа хэвлэнэ.",
  },
  {
    id: "items",
    target: t("order-items"),
    placement: "bottom",
    title: "Үйлчилгээ ба сэлбэг",
    body: "Хийгдэх ажил, сэлбэг, оношилгоо доор жагсана. Мөр бүрийн төлөвийг солих, оношилгооны тайлан бөглөх, үнэ засах боломжтой (эрхээс хамаарна).",
  },
  {
    id: "status",
    target: t("order-status"),
    placement: "left",
    title: "Ажлыг эхлүүлэх, дуусгах",
    body: "Хуудасны төлөвийг эндээс солино. Дуусгахад саад байвал (бөглөөгүй оношилгоо, дуусаагүй ажил, төлбөрийн үлдэгдэл) шалтгааныг нь харуулна.",
  },
  {
    id: "payment",
    target: t("order-payment"),
    placement: "left",
    title: "Төлбөр",
    body: "Нийт дүн, төлсөн, үлдэгдэл энд. Бэлэн, данс, QPay-ээр хэсэгчлэн ч бүртгэж болно — салбарын касс нээлттэй байх шаардлагатай.",
  },
  {
    id: "details",
    target: t("order-details"),
    placement: "left-start",
    title: "Дэлгэрэнгүй ба хүлээн авалт",
    body: "Үйлчлүүлэгч, машин, хариуцагч, товлосон цаг, мөн хүлээн авах үеийн бүртгэл (зураг, гүйлт, гарын үсэг) энд.",
  },
  {
    id: "add-item",
    target: t("order-add-item"),
    placement: "top",
    title: "Эхний мөрөө нэмье",
    body: "Ажил, сэлбэг эсвэл оношилгоог таб-аас сонгож нэмнэ. Нийт дүн, гүйцэтгэлийн явц автоматаар шинэчлэгдэнэ.",
    actions: [
      { label: "Дараа", variant: "secondary", onClick: "finish" },
      {
        label: "Мөр нэмэх",
        variant: "primary",
        onClick: ({ finish }) => {
          finish();
          const form = document.querySelector<HTMLElement>(t("order-add-item"));
          // Таб нь товч тул идэвхтэй табын дараах эхний оролт руу.
          form?.querySelector<HTMLElement>("input:not([type=hidden]):not([disabled]), select:not([disabled])")?.focus();
        },
      },
    ],
  },
];

export function OrderPageTour() {
  return (
    <QuickTour
      tourId="order-detail"
      version={ORDER_TOUR_VERSION}
      steps={STEPS}
      // Dashboard-ын --oc-* token, IBM Plex фонт энэ wrapper дээр — portal-ыг дотор нь хийнэ.
      portalTarget=".landing-ops"
    >
      <ReplayButton />
    </QuickTour>
  );
}

function ReplayButton() {
  const { start } = useTour();
  return (
    <button
      type="button"
      onClick={() => start()}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--oc-line)] px-3 py-1.5 text-sm text-[var(--oc-ink2)] hover:text-[var(--oc-ink)] hover:border-[var(--oc-line2)] transition-colors"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5z" />
      </svg>
      Заавар
    </button>
  );
}
