import { Geist, Geist_Mono } from "next/font/google";
import { getContactPhones } from "@/lib/platform-settings";
import { AppDownload } from "./_components/app-download";
import { CtaBanner } from "./_components/cta-banner";
import { Faq } from "./_components/faq";
import { Features } from "./_components/features";
import { Footer } from "./_components/footer";
import { Hero } from "./_components/hero";
import { HowItWorks } from "./_components/how-it-works";
import { Nav } from "./_components/nav";
import { Personas } from "./_components/personas";
import { Pricing } from "./_components/pricing";
import { RoleLoginBar } from "./_components/role-login-bar";
import { Stats } from "./_components/stats";

// "Ops Console" landing дизайны фонт — зөвхөн энэ хуудсанд scoped (root
// layout-ийн Geist-г хөндөхгүй), .landing-ops wrapper-т variable-аар холбогдоно.
const plexSans = Geist({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-sans",
});
const plexMono = Geist_Mono({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

// Нүүр хуудас «/» дээр шууд (өмнө нь /page/landing руу 307 redirect хийдэг
// байсан — Google нүүр хуудсыг сул үнэлж, хайлтад /page/landing гардаг байв).
export const metadata = {
  title: { absolute: "carservice.mn — Автозасвар, автосервисийн цаг онлайнаар захиалах" },
  alternates: { canonical: "/" },
};

// Үнэ (PlanPrice/PlanFeature) backend-аас ирдэг тул цаг тутам сэргээнэ (ISR).
export const revalidate = 3600;

export default async function LandingPage() {
  const phones = await getContactPhones();
  return (
    <div
      className={`${plexSans.variable} ${plexMono.variable} landing-ops landing-home relative flex flex-col min-h-screen overflow-x-clip`}
    >
      {/* Гарын хэрэглэгч role bar + nav-ын 10+ tab-ыг алгасах (WCAG 2.4.1). */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-[var(--oc-accent-fill)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[var(--oc-on-accent)]"
      >
        Үндсэн агуулга руу алгасах
      </a>
      <RoleLoginBar />
      <Nav />
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        <Hero />
        <Stats />
        <Personas />
        <Features />
        <HowItWorks />
        <Pricing />
        <AppDownload />
        <Faq phones={phones} />
        <CtaBanner />
      </main>
      <Footer />
    </div>
  );
}
