import { PUBLIC_TENANT_WHERE } from "@/lib/tenant-visibility";
import type { CSSProperties } from "react";
import { prisma } from "@/lib/prisma";
import { setBypassContext } from "@/lib/tenant-context";
import { LogoMarqueeFrame } from "./logo-marquee-frame";

/* Бүртгэлтэй (идэвхтэй) байгууллагуудын лого — footer-т copyright-ийн дээр
   урсдаг тууз. Лого оруулаагүй бол эхний үсэгтэй placeholder.
   Server component тул landing-ийн ISR-ээр кэшлэгдэнэ. Footer нь зөвхөн
   нийтэд нээлттэй хуудсанд (landing/contact/terms/privacy) ашиглагддаг тул
   энд bypass тавина. */
export async function LogoMarquee() {
  setBypassContext();
  const tenants = await prisma.tenant.findMany({
    where: PUBLIC_TENANT_WHERE,
    select: { id: true, name: true, logoUrl: true },
    orderBy: { createdAt: "asc" },
  });
  if (tenants.length === 0) return null;

  // Тууз дэлгэцээс богино байвал давталт цоорхойтой харагдана — багадаа 10 болтол давтана.
  let row = tenants;
  while (row.length < 10) row = row.concat(tenants);

  return (
    <div className="max-w-7xl mx-auto my-10 pt-8 border-t border-[var(--oc-line2)]">
      <h2 className="text-center text-[11px] uppercase tracking-widest text-[var(--oc-muted3)] mb-5">
        Бүртгэлтэй байгууллагууд
      </h2>
      {/* Screen reader-т жагсаалтыг НЭГ удаа (тууз давталттай тул бүхэлдээ aria-hidden). */}
      <ul className="sr-only">
        {tenants.map((t) => (
          <li key={t.id}>{t.name}</li>
        ))}
      </ul>
      <LogoMarqueeFrame>
        <div
          aria-hidden="true"
          className="logo-marquee-track flex"
          style={{ "--marquee-duration": `${row.length * 4}s` } as CSSProperties}
        >
          {[0, 1].map((half) => (
            <div key={half} className="flex items-center gap-10 pr-10 shrink-0">
              {row.map((t, i) => (
                <div
                  key={`${t.id}-${i}`}
                  title={t.name}
                  className="flex items-center gap-2.5 shrink-0 opacity-80 hover:opacity-100 transition-opacity"
                >
                  {t.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={t.logoUrl}
                      alt=""
                      loading="lazy"
                      className="h-9 w-9 rounded-lg object-contain bg-[var(--oc-panel2)] border border-[var(--oc-line)]"
                    />
                  ) : (
                    <div className="h-9 w-9 rounded-lg bg-[var(--oc-panel2)] border border-[var(--oc-line)] flex items-center justify-center text-sm font-bold text-[var(--oc-accent-text)]">
                      {t.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <span className="text-sm text-[var(--oc-muted2)] whitespace-nowrap">
                    {t.name}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </LogoMarqueeFrame>
    </div>
  );
}
