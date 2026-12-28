import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getEnabledModules } from "@/lib/plan-modules-server";
import { canCreate, canDelete, canEdit, canView, hasPermission } from "@/lib/auth/roles";
import { BranchSettingsTab, BranchStaffTab } from "./branch-tabs";
import { BranchPaymentMethodsSection } from "./branch-payment-methods";
import { getBranchPaymentConfig } from "@/lib/branch-payment-methods";
import { Btn, BtnLink, Chip } from "@/app/_components/landing-ops-ui";
import type { ReactNode } from "react";
import { prisma } from "@/lib/prisma";
import { BranchForm, BRANCH_FORM_ID } from "../branch-form";
import { PhotoGalleryManager } from "@/app/_components/photo-gallery-manager";
import { listTenantPhotos, MAX_FILES_PER_UPLOAD, MAX_PHOTOS_PER_SCOPE } from "@/lib/tenant-photos";
import { getAddressData } from "@/lib/address";
import { WEEK_DAYS, type Weekday } from "@/lib/branches";
import { getBranchVisibility, SINGLE_BRANCH_LABEL } from "@/lib/branch-visibility";

// Энгийн багц (ганц салбар): гарчигт «салбар» гэж бичихгүй.
export async function generateMetadata() {
  const user = await requireUser();
  const { hideBranches } = await getBranchVisibility(user);
  return { title: hideBranches ? SINGLE_BRANCH_LABEL : "Салбар засах" };
}

function isValidTime(s: string | null): s is string {
  return Boolean(s) && /^([01]\d|2[0-3]):[0-5]\d$/.test(s as string);
}

// Ажиллах цаг + slot тохиргооноос өдрийн зэрэг авах чадварыг тооцоолно.
function dailyCapacity(
  openTime: string | null,
  closeTime: string | null,
  slotMinutes: number | null,
  slotCapacity: number | null,
): number | null {
  if (!isValidTime(openTime) || !isValidTime(closeTime)) return null;
  const [oh, om] = openTime.split(":").map(Number);
  const [ch, cm] = closeTime.split(":").map(Number);
  const totalMin = ch * 60 + cm - (oh * 60 + om);
  if (totalMin <= 0) return null;
  const slots = Math.floor(totalMin / (slotMinutes ?? 30));
  return slots * (slotCapacity ?? 1);
}

export default async function EditBranchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ scheduleWarning?: string }>;
}) {
  const user = await requireUser();
  const auditInPlan = (await getEnabledModules(user.tenant.plan)).has("enable_audit");
  const { hideBranches } = await getBranchVisibility(user);
  // Энгийн багцад жагсаалт энэ хуудас руу буцаадаг тул эрхгүй үед dashboard руу.
  if (!canEdit(user, "branches")) redirect(hideBranches ? "/dashboard" : "/dashboard/branches");
  const { scheduleWarning } = await searchParams;

  const { id } = await params;
  const [branch, addressData, tagOptions, lastAudit] = await Promise.all([
    prisma.branch.findFirst({
      where: { id, tenantId: user.tenantId },
      include: {
        schedules: { select: { weekday: true, isOpen: true, openTime: true, closeTime: true } },
        tags: { select: { id: true, name: true } },
        _count: { select: { users: true } },
      },
    }),
    getAddressData(),
    prisma.branchTag.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.auditLog.findFirst({
      where: { entity: "Branch", entityId: id },
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        user: { select: { firstName: true, lastName: true } },
      },
    }),
  ]);
  if (!branch) notFound();
  // Төлбөрийн арга салбараар («Тохиргоо» таб).
  const paymentConfig = await getBranchPaymentConfig(user.tenantId, branch.id);
  const [photos, staffRows] = await Promise.all([
    listTenantPhotos(user.tenantId, branch.id),
    prisma.user.findMany({
      where: { tenantId: user.tenantId, OR: [{ branchId: branch.id }, { assignableBranchIds: { has: branch.id } }] },
      orderBy: [{ isActive: "desc" }, { firstName: "asc" }],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        isActive: true,
        isOwner: true,
        branchId: true,
        role: { select: { name: true } },
      },
    }),
  ]);
  const staff = staffRows.map((u) => ({
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    phone: u.phone,
    isActive: u.isActive,
    isOwner: u.isOwner,
    home: u.branchId === branch.id,
    roleName: u.role?.name ?? null,
  }));

  const openDays = branch.schedules
    .filter((s) => s.isOpen)
    .map((s) => s.weekday);
  const daySchedules = Object.fromEntries(
    branch.schedules.map((s) => [s.weekday, {
      isOpen: s.isOpen,
      openTime: s.openTime,
      closeTime: s.closeTime,
    }]),
  ) as Record<Weekday, { isOpen: boolean; openTime: string | null; closeTime: string | null }>;

  const capacity = dailyCapacity(
    branch.openTime,
    branch.closeTime,
    branch.slotMinutes,
    branch.slotCapacity,
  );

  // Дутуу мэдээлэл — тус бүр засах табын холбоостой.
  const missing: { text: string; tab: "general" | "location" }[] = [];
  if (!branch.district) missing.push({ text: "Дүүрэг / Сум сонгогдоогүй", tab: "location" });
  if (!branch.khoroo) missing.push({ text: "Хороо / Баг сонгогдоогүй", tab: "location" });
  if (branch.latitude == null || branch.longitude == null)
    missing.push({ text: "Газрын зураг дээр байршил тэмдэглээгүй", tab: "location" });
  if (!branch.phone) missing.push({ text: "Утасны дугаар оруулаагүй", tab: "general" });
  // Шинэ салбарт шошго ЗААВАЛ, харин хуучин шошгогүй салбаруудыг зөвхөн
  // сануулаад орхино — бусад мэдээлэл засахад нь саад болохгүй (харах:
  // app/_actions/branches.ts-ийн requireTag зөвхөн create дээр ажилладаг шийдвэр).
  if (branch.tags.length === 0)
    missing.push({ text: "Бизнесийн төрлүүд сонгогдоогүй (discover-т шүүгдэхгүй)", tab: "general" });

  const shortId = branch.id.slice(-6).toUpperCase();
  const place = [branch.district, branch.khoroo].filter(Boolean).join(", ");
  const title = hideBranches ? SINGLE_BRANCH_LABEL : branch.name;

  return (
    <div className="flex w-full flex-col gap-[18px] p-4 sm:px-8 sm:py-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          {/* Энгийн багц (ганц салбар): салбарын жагсаалт руу буцах замыг нууна. */}
          {hideBranches ? null : (
            <nav className="flex items-center gap-1.5 text-[13px] text-[var(--oc-muted3)]">
              <Link href="/dashboard/branches" className="transition-colors hover:text-[var(--oc-ink)]">
                Салбарууд
              </Link>
              <span>/</span>
              <span className="truncate text-[var(--oc-ink2)]">{branch.name}</span>
            </nav>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-semibold leading-tight text-[var(--oc-ink)]">{title}</h1>
            {hideBranches ? null : (
              <>
                <Chip tone={branch.isActive ? "ok" : "neutral"}>{branch.isActive ? "Ажиллаж байна" : "Идэвхгүй"}</Chip>
                {branch.isPrimary ? <Chip tone="neutral" bordered>Үндсэн салбар</Chip> : null}
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-[var(--oc-muted3)]">
            {hideBranches ? null : (
              <span className="rounded-md border border-dashed border-[var(--oc-line)] px-2 py-0.5 font-plex-mono text-[11.5px]">
                ID {shortId}
              </span>
            )}
            {branch.openTime && branch.closeTime ? (
              <MetaItem icon={<ClockIcon />}>
                <span className="font-plex-mono text-[var(--oc-ink2)]">
                  {branch.openTime}–{branch.closeTime}
                </span>
              </MetaItem>
            ) : null}
            {branch.phone ? (
              <MetaItem icon={<PhoneIcon />}>
                <span className="text-[var(--oc-ink2)]">{branch.phone}</span>
              </MetaItem>
            ) : null}
            {place || branch.address ? (
              <MetaItem icon={<PinIcon />}>
                <span className="text-[var(--oc-ink2)]">{[place, branch.address].filter(Boolean).join(" · ")}</span>
              </MetaItem>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BtnLink href={`/dashboard/branches/${branch.id}/schedule`} variant="ghost">
            Нарийвчилсан хуваарь
          </BtnLink>
          <Btn type="submit" form={BRANCH_FORM_ID}>
            Хадгалах
          </Btn>
        </div>
      </header>

      {/* Энгийн багц: хадгалсны дараах хуваарийн анхааруулга (жагсаалтаас дамжуулсан). */}
      {hideBranches && scheduleWarning && Number(scheduleWarning) > 0 ? (
        <div className="rounded-[10px] border border-[var(--oc-warn)]/30 bg-[var(--oc-warn)]/10 px-4 py-3 text-sm text-[var(--oc-warn)]">
          Хуваарь хадгалагдлаа. {scheduleWarning} захиалгын үргэлжлэх хугацааг шинэ хаах цагт тааруулан богиносголоо.
        </div>
      ) : null}

      <div className="flex flex-wrap items-start gap-[18px]">
        <main className="flex min-w-0 flex-[999_1_600px] flex-col">
          <BranchForm
            addressData={addressData}
            mapApiKey={process.env.GOOGLE_MAP_API_KEY ?? ""}
            mapId={process.env.GOOGLE_MAP_ID ?? ""}
            tagOptions={tagOptions}
            hideBranches={hideBranches}
            tabs={{
              extra: [
                {
                  id: "staff",
                  label: "Ажилтан",
                  badge: staff.length,
                  content: (
                    <BranchStaffTab
                      staff={staff}
                      canOpen={canView(user, "employees")}
                      canAdd={canCreate(user, "employees")}
                    />
                  ),
                },
                {
                  id: "photos",
                  label: "Зураг",
                  badge: photos.length,
                  content: (
                    <section className={`${CARD} p-5 sm:p-6`}>
                      <h2 className="font-semibold text-[var(--oc-ink)]">Салбарын зураг</h2>
                      <p className="mb-4 mt-0.5 text-xs text-[var(--oc-muted3)]">
                        Олон нийтийн хуудас (carservice.mn)-ны дэлгэрэнгүй хэсэгт харагдана.
                      </p>
                      <PhotoGalleryManager
                        photos={photos}
                        branchId={branch.id}
                        max={MAX_PHOTOS_PER_SCOPE}
                        maxPerUpload={MAX_FILES_PER_UPLOAD}
                      />
                    </section>
                  ),
                },
                {
                  id: "settings",
                  label: "Тохиргоо",
                  content: (
                    <BranchSettingsTab
                      branch={{
                        id: branch.id,
                        name: branch.name,
                        isActive: branch.isActive,
                        isPrimary: branch.isPrimary,
                        ratingAvg: branch.ratingAvg?.toString() ?? null,
                        ratingCount: branch.ratingCount,
                      }}
                      canToggle={!hideBranches && canEdit(user, "branches")}
                      canRemove={!hideBranches && canDelete(user, "branches")}
                      reviewsHref={canView(user, "customers") ? "/dashboard/reviews" : null}
                      paymentMethods={
                        paymentConfig ? (
                          <BranchPaymentMethodsSection
                            config={paymentConfig}
                            canManage={hasPermission(user, "cash.manage")}
                            manageHref={hasPermission(user, "cash.manage") ? "/dashboard/payment_methods" : null}
                          />
                        ) : null
                      }
                    />
                  ),
                },
              ],
            }}
            initial={{
              id: branch.id,
              name: branch.name,
              phone: branch.phone,
              city: branch.city,
              district: branch.district,
              khoroo: branch.khoroo,
              address: branch.address,
              latitude: branch.latitude,
              longitude: branch.longitude,
              openTime: branch.openTime,
              closeTime: branch.closeTime,
              slotMinutes: branch.slotMinutes,
              slotCapacity: branch.slotCapacity,
              openDays,
              daySchedules,
              isPrimary: branch.isPrimary,
              tagIds: branch.tags.map((t) => t.id),
            }}
          />
        </main>

        <aside className="flex min-w-0 max-w-full flex-[1_1_300px] flex-col gap-4 lg:max-w-[360px]">
          <section className={`${CARD} flex flex-col gap-3.5 p-5`}>
            <h2 className="text-[15px] font-semibold text-[var(--oc-ink)]">Тойм</h2>
            <div className="grid grid-cols-2 gap-2">
              <StatTile label="Ажилтан" value={String(staff.length)} />
              <StatTile label="Талбай" value={String(branch.slotCapacity ?? 1)} />
              <StatTile label="Өдөрт" value={capacity != null ? `${capacity}` : "—"} unit={capacity != null ? "ажил" : undefined} />
              <StatTile label="Слот" value={String(branch.slotMinutes ?? 30)} unit="мин" />
            </div>
            <div className="flex items-center justify-between rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2.5 text-sm">
              <span className="text-[var(--oc-muted3)]">Онлайн захиалга</span>
              <span className={`flex items-center gap-1.5 font-medium ${branch.isActive ? "text-[var(--oc-ok)]" : "text-[var(--oc-muted3)]"}`}>
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${branch.isActive ? "bg-[var(--oc-ok)]" : "bg-[var(--oc-muted3)]"}`} />
                {branch.isActive ? "Нээлттэй" : "Хаалттай"}
              </span>
            </div>
            {branch.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {branch.tags.map((t) => (
                  <span key={t.id} className="rounded-full border border-[var(--oc-line)] px-2.5 py-0.5 text-xs text-[var(--oc-ink2)]">
                    {t.name}
                  </span>
                ))}
              </div>
            ) : null}
          </section>

          <section className={`${CARD} flex flex-col gap-3 p-5`}>
            <div className="flex items-center gap-2">
              <h2 className="flex-1 text-[15px] font-semibold text-[var(--oc-ink)]">Долоо хоногийн цаг</h2>
              <a href="#tab-schedule" className="text-[13px] font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]">
                Засах
              </a>
            </div>
            <ul className="flex flex-col">
              {WEEK_DAYS.map((d) => {
                const day = daySchedules[d.value];
                const open = day?.isOpen ?? openDays.includes(d.value);
                const from = day?.openTime ?? branch.openTime;
                const to = day?.closeTime ?? branch.closeTime;
                return (
                  <li key={d.value} className="flex items-center justify-between border-t border-[var(--oc-line2)] py-2 text-sm first:border-t-0">
                    <span className="text-[var(--oc-ink2)]">{d.long}</span>
                    {open ? (
                      <span className="font-plex-mono text-[13px] text-[var(--oc-ink)]">
                        {from && to ? `${from}–${to}` : "Нээлттэй"}
                      </span>
                    ) : (
                      <span className="text-[13px] text-[var(--oc-muted3)]">Амралт</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {missing.length > 0 ? (
            <section className="flex flex-col gap-2.5 rounded-2xl border border-[var(--oc-warn)]/30 bg-[var(--oc-warn)]/[0.07] p-5">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--oc-ink)]">
                <span aria-hidden="true" className="grid h-5 w-5 place-items-center rounded-full bg-[var(--oc-warn)] text-[11px] font-bold text-[var(--oc-panel)]">
                  !
                </span>
                Дутуу мэдээлэл
              </h2>
              <ul className="flex flex-col gap-1">
                {missing.map((m) => (
                  <li key={m.text}>
                    <a
                      href={`#tab-${m.tab}`}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] text-[var(--oc-ink2)] transition-colors hover:bg-[var(--oc-panel)]"
                    >
                      {m.text}
                      <span aria-hidden="true" className="shrink-0 text-[var(--oc-accent-text)]">→</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className={`${CARD} flex flex-col gap-1.5 p-5`}>
            <div className="font-plex-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--oc-muted3)]">Сүүлд шинэчилсэн</div>
            {lastAudit ? (
              <p className="text-sm text-[var(--oc-ink2)]">
                {lastAudit.user ? `${lastAudit.user.lastName} ${lastAudit.user.firstName}` : "Систем"}{" "}
                <span className="font-plex-mono text-xs text-[var(--oc-muted3)]">
                  · {lastAudit.createdAt.toLocaleDateString("mn-MN")}{" "}
                  {lastAudit.createdAt.toLocaleTimeString("mn-MN", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </p>
            ) : (
              <p className="text-sm text-[var(--oc-muted3)]">Түүх алга.</p>
            )}
            {auditInPlan ? (
              <Link
                href={`/dashboard/audit?entity=Branch&q=${branch.id}`}
                className="mt-1 text-[13px] font-medium text-[var(--oc-accent-text)] transition-colors hover:text-[var(--oc-ink)]"
              >
                Аудит лог харах →
              </Link>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}

const CARD = "rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)]";

function StatTile({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[10px] bg-[var(--oc-panel2)] px-3 py-2.5">
      <span className="text-xs text-[var(--oc-muted3)]">{label}</span>
      <span className="font-plex-mono text-lg font-semibold text-[var(--oc-ink)]">
        {value}
        {unit ? <span className="ml-1 font-sans text-xs font-normal text-[var(--oc-muted3)]">{unit}</span> : null}
      </span>
    </div>
  );
}

function MetaItem({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span aria-hidden="true" className="shrink-0 text-[var(--oc-muted3)]">
        {icon}
      </span>
      {children}
    </span>
  );
}

const ICON = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function ClockIcon() {
  return (
    <svg {...ICON}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg {...ICON}>
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg {...ICON}>
      <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
