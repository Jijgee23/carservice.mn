import { Container } from "./landing-ops-ui";
import { formatCount, getLandingStats } from "./landing-stats";

// Тоонууд бодит DB-ээс (landing-stats.ts). 0 эсвэл хангалтгүй түүвэртэй
// үзүүлэлтийг харуулахгүй — шалгаж болохгүй тоо итгэлийг бууруулна.
export async function Stats() {
  const s = await getLandingStats();
  const items = [
    s.tenants > 0 && { value: formatCount(s.tenants), label: "Засварын газар" },
    s.ordersLast30d > 0 && {
      value: formatCount(s.ordersLast30d),
      label: "Сүүлийн 30 хоногийн засварын хуудас",
    },
    s.makes > 0 && { value: formatCount(s.makes), label: "Машины марк" },
    s.rating != null && {
      value: `${s.rating.toFixed(1)}★`,
      label: `Дундаж үнэлгээ (${formatCount(s.reviewCount)} үнэлгээ)`,
    },
  ].filter((x): x is { value: string; label: string } => Boolean(x));
  if (items.length === 0) return null;

  const cols =
    items.length >= 4 ? "lg:grid-cols-4" : items.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2";

  return (
    <section aria-label="Тоон үзүүлэлт" className="border-y border-[var(--oc-line2)] bg-[var(--oc-panel)]">
      <Container>
        <dl className={`grid gap-px bg-[var(--oc-line2)] sm:grid-cols-2 ${cols}`}>
          {items.map((s) => (
            <div key={s.label} className="flex flex-col-reverse bg-[var(--oc-panel)] py-9 pr-2 lg:pl-7 lg:first:pl-0">
              <dt className="mt-2 text-[13.5px] text-[var(--oc-muted2)]">{s.label}</dt>
              <dd className="font-plex-mono text-[34px] font-semibold text-[var(--oc-ink)] tabular-nums">
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
