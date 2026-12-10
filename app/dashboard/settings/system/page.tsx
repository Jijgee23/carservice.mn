import { requireUser } from "@/lib/auth";
import { Chip } from "@/app/_components/landing-ops-ui";
import { isPushConfigured } from "@/lib/firebase-admin";
import { prisma } from "@/lib/prisma";
import { UnitsSection } from "../units-section";
import { Section, SettingsHeader } from "../_components/compact";

export const metadata = {
  title: "Системийн тохиргоо",
};

export default async function SystemSettingsPage() {
  const user = await requireUser();

  const units = await prisma.unit.findMany({
    where: { tenantId: user.tenantId },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: { id: true, name: true, code: true, isActive: true },
  });

  const pushConfigured = isPushConfigured();

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      <SettingsHeader title="Системийн тохиргоо" description="Үйлчилгээ, бараа бүртгэхэд ашиглах лавлах өгөгдөл." />

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <div className="lg:col-span-2">
          <Section title="Хэмжих нэгжүүд" description="Үйлчилгээ, бараа, сэлбэгийн нэгж (ширхэг, цаг, литр, кг, м г.м.).">
            <UnitsSection units={units} />
          </Section>
        </div>

        <Section
          title="Мэдэгдэл"
          description="Мобайл апп руу push илгээх Firebase тохиргоо."
          aside={
            <Chip tone={pushConfigured ? "ok" : "danger"} bordered>
              {pushConfigured ? "Идэвхтэй" : "Тохируулаагүй"}
            </Chip>
          }
        >
          {pushConfigured ? (
            <p className="text-xs text-[var(--oc-muted3)]">Push мэдэгдэл илгээгдэж байна.</p>
          ) : (
            <p className="text-xs text-[var(--oc-muted3)]">
              Серверт <code className="font-plex-mono">FIREBASE_SERVICE_ACCOUNT_BASE64</code> (эсвэл{" "}
              <code className="font-plex-mono">FIREBASE_SERVICE_ACCOUNT</code> /{" "}
              <code className="font-plex-mono">FIREBASE_SERVICE_ACCOUNT_FILE</code>) тохируулаагүй тул push илгээгдэхгүй.
            </p>
          )}
        </Section>
      </div>
    </div>
  );
}
