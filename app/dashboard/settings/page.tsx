import Link from "next/link";
import { redirect } from "next/navigation";
import { Chip } from "@/app/_components/landing-ops-ui";
import { HashTabs } from "@/app/_components/tabs";
import { PLAN_LABEL } from "@/lib/subscription";
import { requireUser } from "@/lib/auth";
import { getEnabledModules } from "@/lib/plan-modules-server";
import { prisma } from "@/lib/prisma";
import { CreditScoreCard } from "@/app/_components/credit-score-card";
import type { CreditBreakdown } from "@/lib/credit-score";
import { getCreditSettings } from "@/lib/credit-score-server";
import { AppointmentReminderForm } from "./appointment-reminder-form";
import { LogoForm } from "./logo-form";
import { PhotoGalleryManager } from "@/app/_components/photo-gallery-manager";
import { listTenantPhotos, MAX_FILES_PER_UPLOAD, MAX_PHOTOS_PER_SCOPE } from "@/lib/tenant-photos";
import { TenantForm } from "./tenant-form";
import { ServiceKeysPicker } from "../_components/service-keys-picker";
import { loadServiceKeyChoices } from "@/lib/tenant-service-keys";

export const metadata = {
  title: "Байгууллагын тохиргоо",
};

function SectionPanel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`${CARD} p-5 sm:p-6`}>
      <div className="mb-5 flex flex-col gap-0.5">
        <h2 className="text-[15px] font-semibold text-[var(--oc-ink)]">{title}</h2>
        {description ? <p className="text-xs leading-[17px] text-[var(--oc-muted3)]">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

const CARD = "rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)]";

const OTHER_SETTINGS = [
  { href: "/dashboard/settings/orders", label: "Засварын хуудас", hint: "Нээх үеийн шаардлага, шалгах жагсаалт" },
  { href: "/dashboard/settings/roles", label: "Эрхийн тохиргоо", hint: "Ролийн эрхийг байгууллагад тохируулах" },
  { href: "/dashboard/settings/system", label: "Системийн", hint: "Нэгж, ерөнхий тохиргоо" },
  { href: "/dashboard/settings/subscription", label: "Багц", hint: "Төлбөр, багц сунгах" },
] as const;

export default async function SettingsPage() {
  const user = await requireUser();
  const modules = await getEnabledModules(user.tenant.plan);

  const tenant = await prisma.tenant.findUnique({
    where: { id: user.tenantId },
  });
  if (!tenant) redirect("/dashboard");
  const [creditSettings, serviceKeyChoices, photos] = await Promise.all([
    getCreditSettings(),
    user.isOwner ? loadServiceKeyChoices(user.tenantId) : Promise.resolve(null),
    user.isOwner ? listTenantPhotos(user.tenantId, null) : Promise.resolve(null),
  ]);

  const reminderInPlan = modules.has("enable_appointments");
  const tabs = [
    {
      id: "general",
      label: "Үндсэн мэдээлэл",
      content: (
        <SectionPanel title="Үндсэн мэдээлэл" description="Нэр, регистр, холбоо барих мэдээлэл, онлайн захиалга, кассын горим.">
          <TenantForm
            initial={{
              name: tenant.name,
              registerNumber: tenant.registerNumber,
              email: tenant.email ?? "",
              phone1: tenant.phone1,
              phone2: tenant.phone2,
              acceptsOnlineBooking: tenant.acceptsOnlineBooking,
              requireCashSession: tenant.requireCashSession,
            }}
            onlineBookingInPlan={reminderInPlan}
          />
        </SectionPanel>
      ),
    },
    {
      id: "brand",
      label: "Лого, зураг",
      badge: photos && photos.length > 0 ? photos.length : undefined,
      content: (
        <>
          <SectionPanel title="Лого" description="Платформ дотор болон нэхэмжлэхэд харагдана.">
            <LogoForm currentLogoUrl={tenant.logoUrl} />
          </SectionPanel>
          {photos ? (
            <SectionPanel
              title="Байгууллагын зураг"
              description="Олон нийтийн хуудас (carservice.mn)-ны дэлгэрэнгүй хэсэгт харагдана. Салбар бүрийн зургийг салбарын хуудасны «Зураг» табаас оруулна."
            >
              <PhotoGalleryManager photos={photos} max={MAX_PHOTOS_PER_SCOPE} maxPerUpload={MAX_FILES_PER_UPLOAD} />
            </SectionPanel>
          ) : null}
        </>
      ),
    },
    ...(serviceKeyChoices && serviceKeyChoices.keys.length > 0
      ? [
          {
            id: "services",
            label: "Үйлчилгээ",
            badge: serviceKeyChoices.selectedIds.length || undefined,
            content: (
              <SectionPanel
                title="Үзүүлдэг үйлчилгээ"
                description="Жолооч нар хийлгэх ажлаараа хайхад (carservice.mn/book, газрын зураг) танай байгууллага эдгээрээр гарна. Онлайн цаг захиалгад ашиглагдана."
              >
                <ServiceKeysPicker keys={serviceKeyChoices.keys} initialSelected={serviceKeyChoices.selectedIds} />
              </SectionPanel>
            ),
          },
        ]
      : []),
    ...(reminderInPlan
      ? [
          {
            id: "booking",
            label: "Цаг захиалга",
            content: (
              <SectionPanel
                title="Цаг захиалгын сануулга"
                description="Товлосон цагаас хэдэн хугацааны өмнө үйлчлүүлэгчид сануулга илгээхийг тохируулна."
              >
                <AppointmentReminderForm initialMinutes={tenant.appointmentReminderLeadMinutes} />
              </SectionPanel>
            ),
          },
        ]
      : []),
    {
      id: "credit",
      label: "Credit score",
      content: (
        <SectionPanel
          title="Credit score"
          description="Үйлчлүүлэгчийн үнэлгээ, цаг захиалга баталсан, засвар дуусгасан, хугацаандаа дуусгасан хувиас өдөр бүр тооцогдоно."
        >
          <CreditScoreCard
            score={tenant.creditScore}
            breakdown={tenant.creditBreakdown as CreditBreakdown | null}
            updatedAt={tenant.creditUpdatedAt}
            threshold={creditSettings.threshold}
            blocked={tenant.creditSuspended ? "suspended" : tenant.creditHidden ? "hidden" : null}
          />
        </SectionPanel>
      ),
    },
  ];

  return (
    <div className="flex w-full flex-col gap-[18px] p-4 sm:px-8 sm:py-6">
      <header className="flex flex-wrap items-center gap-4">
        {tenant.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- /uploads нь runtime файл
          <img
            src={tenant.logoUrl}
            alt=""
            className="h-14 w-14 shrink-0 rounded-xl border border-[var(--oc-line)] bg-[#fff] object-contain p-1"
          />
        ) : (
          <span
            aria-hidden="true"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-[var(--oc-ink)] text-xl font-semibold text-[var(--oc-panel)]"
          >
            {tenant.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px] text-[var(--oc-muted3)]">Тохиргоо / Байгууллагын</span>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-semibold leading-tight text-[var(--oc-ink)]">{tenant.name}</h1>
            <Chip tone="neutral" bordered>
              {PLAN_LABEL[tenant.plan] ?? tenant.plan}
            </Chip>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--oc-ink2)]">
            {tenant.registerNumber ? <span>РД {tenant.registerNumber}</span> : null}
            {tenant.phone1 ? <span className="font-plex-mono">{tenant.phone1}</span> : null}
            {tenant.email ? <span>{tenant.email}</span> : null}
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-start gap-[18px]">
        <main className="flex min-w-0 flex-[999_1_600px] flex-col">
          <HashTabs tabs={tabs} label="Байгууллагын тохиргооны хэсгүүд" />
        </main>

        <aside className="flex min-w-0 max-w-full flex-[1_1_300px] flex-col gap-4 lg:max-w-[360px]">
          <section className={`${CARD} flex flex-col p-5`}>
            <h2 className="pb-1.5 text-[15px] font-semibold text-[var(--oc-ink)]">Байгууллага</h2>
            <KV label="Slug">
              <span className="font-plex-mono">{tenant.slug}</span>
            </KV>
            <KV label="Багц">{PLAN_LABEL[tenant.plan] ?? tenant.plan}</KV>
            <KV label="Онлайн захиалга">
              <span className={tenant.acceptsOnlineBooking ? "text-[var(--oc-ok)]" : "text-[var(--oc-muted3)]"}>
                {tenant.acceptsOnlineBooking ? "Нээлттэй" : "Хаалттай"}
              </span>
            </KV>
            <KV label="Бүртгүүлсэн">{tenant.createdAt.toLocaleDateString("mn-MN")}</KV>
          </section>

          <nav aria-label="Бусад тохиргоо" className={`${CARD} flex flex-col p-2`}>
            <span className="px-3 pb-1 pt-2.5 font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">
              Бусад тохиргоо
            </span>
            {OTHER_SETTINGS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 transition-colors hover:bg-[var(--oc-panel2)]"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium text-[var(--oc-ink)]">{l.label}</span>
                  <span className="truncate text-xs text-[var(--oc-muted3)]">{l.hint}</span>
                </span>
                <span aria-hidden="true" className="text-[var(--oc-muted3)]">
                  →
                </span>
              </Link>
            ))}
          </nav>
        </aside>
      </div>
    </div>
  );
}

function KV({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-t border-[var(--oc-line2)] py-2.5 text-sm first-of-type:border-t-0">
      <span className="shrink-0 text-[var(--oc-muted3)]">{label}</span>
      <span className="min-w-0 text-right text-[var(--oc-ink2)]">{children}</span>
    </div>
  );
}
