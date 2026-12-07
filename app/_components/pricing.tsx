import { planFeatureLines } from "@/lib/plan-modules";
import { getEnabledModules } from "@/lib/plan-modules-server";
import { loadTrialSettings } from "@/lib/plan-trials";
import { prisma } from "@/lib/prisma";
import { setBypassContext } from "@/lib/tenant-context";
import { Container, Eyebrow } from "./landing-ops-ui";
import { PricingCards, type PlanCardData } from "./pricing_card";

type PlanKey = "FREE" | "BUSINESS" | "ENTERPRISE";

const PLAN_ORDER: PlanKey[] = ["FREE", "BUSINESS", "ENTERPRISE"];

const PLAN_META: Record<
  PlanKey,
  {
    name: string;
    desc: string;
    cta: string;
    href: string;
    highlighted: boolean;
    fallbackPrice: string;
  }
> = {
  FREE: {
    name: "Энгийн",
    desc: "Жижиг сервис, дөнгөж эхэлж буй багуудад.",
    cta: "Үнэгүй бүртгүүлэх",
    href: "/page/signup",
    highlighted: false,
    fallbackPrice: "Үнэгүй",
  },
  BUSINESS: {
    name: "Бизнес",
    desc: "Олон мастертай, өсөн нэмэгдэж буй сервисүүдэд.",
    cta: "Үнийн санал авах",
    href: "/page/quote?plan=business",
    highlighted: true,
    fallbackPrice: "Үнийн саналаар",
  },
  ENTERPRISE: {
    name: "Энтерпрайз",
    desc: "Сүлжээ, олон салбартай байгууллагуудад.",
    cta: "Үнийн санал авах",
    href: "/page/quote",
    highlighted: false,
    fallbackPrice: "Үнийн саналаар",
  },
};

export async function Pricing() {
  setBypassContext();
  const [planModules, trials] = await Promise.all([
    Promise.all(PLAN_ORDER.map((p) => getEnabledModules(p))),
    loadTrialSettings(prisma),
  ]);
  const modulesByPlan = new Map(PLAN_ORDER.map((p, i) => [p, planModules[i]]));

  const plans: PlanCardData[] = PLAN_ORDER.map((plan) => {
    const meta = PLAN_META[plan];

    // Төлбөртэй багцын үнийг нийтэд харуулахгүй — «Үнийн саналаар» + үнийн санал авах.
    // (Бодит үнэ PlanPrice-д хэвээр; нэвтэрсэн тенант өөрийн хуудсанд харна.)
    const price = plan === "FREE" ? "Үнэгүй" : meta.fallbackPrice;
    const period = "";

    const featureList = planFeatureLines(modulesByPlan.get(plan) ?? new Set());

    // Туршилтын мэдээллийг super admin-ий тохиргооноос (PlanTrialSetting) — hardcode биш.
    const trial = plan === "FREE" ? null : trials[plan];
    const trialNote = trial?.enabled
      ? `${trial.days} хоног үнэгүй туршина · карт шаардахгүй`
      : plan === "FREE"
        ? "Хугацаагүй үнэгүй · карт шаардахгүй"
        : null;

    return {
      key: plan,
      name: meta.name,
      desc: meta.desc,
      cta: meta.cta,
      href: meta.href,
      highlighted: meta.highlighted,
      price,
      period,
      features: featureList,
      trialNote,
    };
  });

  return (
    <Container className="pt-24">
      <div id="price" className="scroll-mt-24">
        <Eyebrow>Үнэ</Eyebrow>
        <h2 className="mb-2 mt-4 text-3xl sm:text-4xl lg:text-[40px] font-semibold tracking-[-0.03em] text-[var(--oc-ink)]">
          Жижиг сервисээс эхлээд сүлжээ хүртэл
        </h2>
        <p className="mb-10 text-[15.5px] text-[var(--oc-muted2)]">
          Үнэгүй эхэлж, бизнесийнхээ хэмжээгээр өсөөрэй. Бизнес, Энтерпрайз багцад танай хэрэгцээнд тааруулсан үнийн санал өгнө.
        </p>

        <PricingCards plans={plans} />
      </div>
    </Container>
  );
}