"use client";

import { QuickTour, type TourStep } from "@/app/_components/quick-tour/QuickTour";

/**
 * «Шинэ засварын хуудас»-ны заавар — анх орсон ажилтанд нэг удаа автоматаар гарна
 * (localStorage `tour:new-order:v1:done`), дараа нь толгойн «Заавар» товчоор дахин үзнэ.
 * Target-ууд нь order-form.tsx / page.tsx-ийн `data-tour="new-order-*"`; багц/тохиргооноос
 * шалтгаалж нуугдсан талбарын (жишээ нь ганц мастер, FREE багцын хүлээн авалт) алхам алгасагдана.
 * Текстийг өөрчлөхөд version-ийг өсгөвөл бүх хэрэглэгчид дахин харагдана.
 */
const NEW_ORDER_TOUR_VERSION = 1;

const t = (id: string) => `[data-tour="${id}"]`;

const STEPS: TourStep[] = [
  {
    id: "welcome",
    target: null,
    title: "Шинэ засварын хуудас нээх",
    body: "Машин хүлээж авахдаа эхлээд хуудсаа нээнэ: машин, үйлчлүүлэгч, мастер, хүлээн авалтыг бөглөөд үүсгэнэ. Ажил, сэлбэгийн мөрийг үүсгэсний дараа нэмнэ. Хүссэн үедээ дээд талын «Заавар» товчоор дахин үзнэ.",
  },
  {
    id: "vehicle",
    target: t("new-order-vehicle"),
    placement: "bottom-start",
    title: "Машинаа сонгоно",
    body: "Улсын дугаар, марк эсвэл эзэмшигчээр хайна. Сонгоход эзэмшигч нь үйлчлүүлэгчийн талбарт автоматаар бичигдэнэ. Бүртгэлгүй бол дугаараа бичээд шууд бүртгэнэ.",
  },
  {
    id: "customer",
    target: t("new-order-customer"),
    placement: "bottom-start",
    title: "Үйлчлүүлэгч",
    body: "Нэр, утас, регистрээр хайна. Олдохгүй бол хайсан утгаараа шинээр бүртгэж болно.",
  },
  {
    id: "assignee",
    target: t("new-order-assignee"),
    placement: "bottom-start",
    title: "Хариуцах мастер",
    body: "Ажлыг хариуцах мастерыг сонгоно. Байгууллагын тохиргооноос хамаарч заавал сонгох шаардлагатай байж болно.",
  },
  {
    id: "schedule",
    target: t("new-order-schedule"),
    placement: "bottom-start",
    title: "Хүлээн авах цаг",
    body: "«Одоо», «Маргааш» зэрэг товчоор эсвэл календараас цагаа сонгоно. Дээр тухайн өдрийн хуваарь гарч, мастеруудын ачааллыг харуулна.",
  },
  {
    id: "intake",
    target: t("new-order-intake"),
    placement: "bottom-start",
    title: "Хүлээн авалт",
    body: "«Хүлээн авах» дээр дарж нээгдэх цонхонд машиныг хүлээн авах үеийн зураг, гүйлт, шалгах хуудас, гарын үсгийг бүртгэнэ. Гомдол, хүсэлтийг хажуугийн товчоор бичнэ. Байгууллагын тохиргоогоор зарим нь заавал байж болно.",
  },
  {
    id: "payment",
    target: t("new-order-payment"),
    placement: "top-start",
    title: "Төлбөрийн нөхцөл",
    body: "«Энгийн» — дуусгахад төлбөр бүрэн төлөгдсөн байна. «Дараа тооцоо» — тооцоог дараа нийлнэ. «Дотоод засвар» — төлбөргүй, дотоод зардалд бүртгэгдэнэ.",
  },
  {
    id: "submit",
    target: t("new-order-submit"),
    placement: "left",
    title: "Хуудсаа үүсгэнэ",
    body: "Баруун талын хураангуйгаар бөглөснөө шалгаад «Засварын хуудас үүсгэх»-ийг дарна. Дараа нь нээгдэх хуудсанд ажил, сэлбэг, оношилгоогоо нэмнэ.",
  },
];

export function NewOrderPageTour() {
  return (
    <QuickTour
      tourId="new-order"
      version={NEW_ORDER_TOUR_VERSION}
      steps={STEPS}
      // Dashboard-ын --oc-* token, IBM Plex фонт энэ wrapper дээр — portal-ыг дотор нь хийнэ.
      portalTarget=".landing-ops"
    />
  );
}
