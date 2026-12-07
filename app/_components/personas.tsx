import Link from "next/link";
import { Container, Eyebrow } from "./landing-ops-ui";

const PERSONAS = [
  {
    role: "Засварын газрын эзэн",
    title: "Олон салбараа нэг дороос удирдаарай",
    desc: "Орлого, ачаалал, нөөц, ажилтнуудын гүйцэтгэлийг бодит цагт хянаарай. Шийдвэрээ өгөгдөл дээр тулгуурлан гаргаарай.",
    links: [
      { href: "/page/signup", label: "Үнэгүй бүртгүүлэх" },
      { href: "/page/quote", label: "Олон салбарт үнийн санал авах" },
    ],
  },
  {
    role: "Менежер / Мастер",
    title: "Өдрийн ажлын явц гартаа",
    desc: "Засварын хуудас, машины түүх, ашиглах сэлбэг — гар утаснаасаа л шууд харна. Жагсаалт хэвлэх шаардлагагүй.",
    links: [{ href: "/page/login", label: "Ажилтнаар нэвтрэх" }],
  },
  {
    role: "Хэрэглэгч",
    title: "Машиныхаа эрүүл мэндийг мэдэх",
    desc: "Өмнөх засваруудын түүх, дараагийн техникийн үйлчилгээний (ТО) хугацаа, үнийн саналыг утсаараа харна.",
    links: [
      { href: "/discover", label: "Засварын газар хайж цаг захиалах" },
      { href: "/login", label: "Утасны дугаараа оруулж нэвтрэх" },
    ],
  },
];

export function Personas() {
  return (
    <Container className="pt-24">
      <Eyebrow>Хэнд зориулсан</Eyebrow>
      <h2 className="mt-4 mb-10 text-3xl sm:text-4xl lg:text-[40px] font-semibold tracking-[-0.03em] text-[var(--oc-ink)]">
        Засварын салбартай холбоотой хүн бүхэнд
      </h2>

      <div className="grid gap-6 lg:grid-cols-3">
        {PERSONAS.map((p) => (
          <div
            key={p.role}
            className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-9 py-[34px]"
          >
            <div className="font-plex-mono text-[12px] uppercase tracking-[0.14em] text-[var(--oc-accent-text)]">
              {p.role}
            </div>
            <h3 className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-[var(--oc-ink)]">
              {p.title}
            </h3>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--oc-muted)]">{p.desc}</p>
            {p.links ? (
              <div className="mt-6 flex flex-col items-start gap-2.5">
                {p.links.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className="inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)] transition-colors"
                  >
                    <span aria-hidden="true" className="font-plex-mono">→</span>
                    {l.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </Container>
  );
}
