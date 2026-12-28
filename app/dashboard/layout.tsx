import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import {
  AdminSidebar,
  MobileTopbar,
} from "@/app/_components/admin-sidebar";
import { SubscriptionBanner } from "@/app/_components/subscription-banner";
import { SubscriptionGuard } from "@/app/_components/subscription-guard";
import { ToastProvider } from "@/app/_components/toast";
import { WebPushBar } from "@/app/_components/web-push";
import { BranchRosterSync } from "./branch-roster-sync";
import { BranchSwitcher } from "./branch-switcher";
import { requireUser } from "@/lib/auth";
import { canChooseAllBranches, canCreate, canView, eligibleBranchIds, hasPermission } from "@/lib/auth/roles";
import { ALL_BRANCHES } from "@/lib/auth/session";
import { resolveTodayLockedBranch } from "@/lib/employee-branch-lock";
import { MODULE_LIMIT_CODES } from "@/lib/plan-limits";
import { getBranchVisibility, SINGLE_BRANCH_LABEL } from "@/lib/branch-visibility";
import { getEnabledModules } from "@/lib/plan-modules-server";
import { prisma } from "@/lib/prisma";
import { getSubscriptionState } from "@/lib/subscription-server";
import { setTenantContext } from "@/lib/tenant-context";
import { loadServiceKeyChoices } from "@/lib/tenant-service-keys";
import { NewOrderButton, QuickSearch } from "./_components/quick-actions";
import { StaffNotificationBell } from "@/app/_components/staff-notification-bell";
import { ThemeToggle } from "@/app/_components/theme-toggle";
import { signOutAction } from "@/app/_actions/auth";
import { ServiceKeysGate } from "./_components/service-keys-gate";
import { ShopNameGate } from "./_components/shop-name-gate";

// Ops Console дизайны фонт — landing/auth хуудсуудтай ижил механизм, зөвхөн
// dashboard route-д scoped (бусад апп — account/system — Geist хэвээр).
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


// Хувийн хэсэг — хайлтын системд индекслэхгүй (app/robots.ts-ийн Disallow-тай хамт).
export const metadata = { robots: { index: false, follow: false } };

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  // requireUser() нь cache()-тэй бөгөөд context-оо өөрийн async frame дотор тавьдаг — layout нь page-тэй зэрэгцэн
  // render хийгддэг тул тэр context энд үргэлж дамждаггүй байсан (прод: «Tenant context тохируулагдаагүй
  // (Notification.count)», /dashboard-ийн ~20% нь 500). Тиймээс layout өөрөө, query-үүдийнхээ өмнө тавина
  // ((app)/layout.tsx-ийн setBypassContext()-тэй ижил зарчим).
  setTenantContext(user.tenantId);
  const initials =
    (user.firstName[0] ?? "") + (user.lastName[0] ?? "");
  const userName = `${user.firstName} ${user.lastName}`.trim();

  // Ажиллах салбар солих сонголтод зориулж (харах: ./branch-switcher.tsx) —
  // /page/choose-branch/page.tsx-ийн адил eligible-аар хязгаарлана.
  const allowAllBranches = canChooseAllBranches(user);
  const eligible = eligibleBranchIds(user);
  const restrictToEligible = !user.isOwner && eligible.length > 0;

  const [subState, unreadNotifications, switchableBranches, lockedBranch, enabledModules, branchVisibility] = await Promise.all([
    getSubscriptionState(user.tenantId),
    prisma.notification.count({
      where: { userId: user.id, readAt: null },
    }),
    prisma.branch.findMany({
      where: {
        tenantId: user.tenantId,
        isActive: true,
        ...(restrictToEligible ? { id: { in: eligible } } : {}),
      },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      select: { id: true, name: true },
    }),
    // Өнөөдрийн ажлын хувиараар тодорхой салбар "түгжигдсэн" эсэх — байвал
    // switcher-ийг унтраагаад, session хуучирсан бол автоматаар шинэчилнэ
    // (харах: ./branch-roster-sync.tsx, lib/employee-branch-lock.ts).
    resolveTodayLockedBranch(user),
    // Багцад ороогүй модулиуд — цэсэнд түгжээ тэмдэгтэй харагдана.
    getEnabledModules(user.tenant.plan),
    // Энгийн багц + ганц салбар бол «салбар»-ыг UI-аас нууна.
    getBranchVisibility(user),
  ]);
  const singleBranchNav = branchVisibility.hideBranches
    ? {
      href: `/dashboard/branches/${branchVisibility.singleBranchId}`,
      label: SINGLE_BRANCH_LABEL,
    }
    : null;
  const canSeeOrders = canView(user, "orders") || hasPermission(user, "orders.viewOwn");
  const lockedModules = MODULE_LIMIT_CODES.filter((m) => !enabledModules.has(m));
  // Эзэн «үзүүлдэг үйлчилгээ»-гээ баталгаажуулаагүй бол (шинэ бүртгэл эсвэл
  // хуучин байгууллага) хааж болохгүй dialog — /book, /discover хайлтад хэрэгтэй.
  const serviceKeyChoices = user.isOwner ? await loadServiceKeyChoices(user.tenantId) : null;
  // Хувь хүний регистрээр бүртгүүлсэн бол нэр нь эзний овог нэр — эхлээд
  // засварын нэрээ оруулна (дараа нь үйлчилгээний сонголт).
  const shopNameRow = user.isOwner
    ? await prisma.tenant.findUnique({
        where: { id: user.tenantId },
        select: { name: true, shopNameConfirmedAt: true },
      })
    : null;
  const showShopNameGate = shopNameRow != null && shopNameRow.shopNameConfirmedAt == null;
  const showServiceKeysGate =
    !showShopNameGate &&
    serviceKeyChoices != null && !serviceKeyChoices.confirmed && serviceKeyChoices.keys.length > 0;

  return (
    <ToastProvider>
      <div
        className={`${plexSans.variable} ${plexMono.variable} landing-ops min-h-screen bg-[var(--oc-carbon)] flex`}
      >
        <AdminSidebar
          tenantName={user.tenant.name}
          tenantLogoUrl={user.tenant.logoUrl}
          isOwner={user.isOwner}
          permissions={user.role?.permissions ?? []}
          lockedModules={lockedModules}
          singleBranchNav={singleBranchNav}
          notificationUnread={unreadNotifications}
        />
        <div className="app-content-offset flex-1 min-w-0 min-h-screen flex flex-col relative isolate">
          <MobileTopbar
            tenantName={user.tenant.name}
            tenantLogoUrl={user.tenant.logoUrl}
            initials={initials.toUpperCase()}
            isOwner={user.isOwner}
            permissions={user.role?.permissions ?? []}
            lockedModules={lockedModules}
            singleBranchNav={singleBranchNav}
            notificationUnread={unreadNotifications}
          />
          <SubscriptionGuard locked={subState.locked} isOwner={user.isOwner} />

          {/* Ерөнхий header: бүтэн өргөний мөр — зүүнд хайлт, баруунд салбар + үндсэн үйлдэл. */}
          <header className="flex flex-wrap items-center gap-3 border-b border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 py-3 sm:px-6 lg:px-8">
            {canSeeOrders ? <QuickSearch /> : null}
            <div className="flex w-full min-w-0 items-center gap-2 sm:contents">
              {!branchVisibility.hideBranches &&
              (user.workingBranchId === ALL_BRANCHES || user.workingBranch) ? (
                <BranchSwitcher
                  firstName={user.firstName}
                  currentBranch={user.workingBranch}
                  currentIsAll={user.workingBranchId === ALL_BRANCHES}
                  branches={switchableBranches}
                  allowAllBranches={allowAllBranches}
                  locked={Boolean(lockedBranch)}
                />
              ) : null}
              <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
                {canSeeOrders && canCreate(user, "orders") ? <NewOrderButton /> : null}
                {/* Хонх, горим, аватар, гарах: desktop (sidebar-тай) үед л; утсан дээр MobileTopbar/drawer-т байгаа. */}
                <div className="hidden items-center gap-2 lg:flex">
                  <StaffNotificationBell initialUnread={unreadNotifications} variant="boxed" />
                  <ThemeToggle variant="boxed" />
                  <Link
                    href="/dashboard/profile"
                    title={userName}
                    aria-label={`Профайл — ${userName}`}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--oc-ink)] text-[13px] font-semibold text-[var(--oc-panel)] transition-opacity hover:opacity-90"
                  >
                    {initials.toUpperCase()}
                  </Link>
                  <form action={signOutAction}>
                    <button
                      type="submit"
                      aria-label="Гарах"
                      title="Гарах"
                      className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--oc-line2)] bg-[var(--oc-panel)] text-[var(--oc-muted)] transition-colors hover:bg-[var(--oc-panel2)] hover:text-[var(--oc-ink)]"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                      </svg>
                    </button>
                  </form>
                </div>
              </div>
            </div>
            <BranchRosterSync
              lockedBranchId={lockedBranch?.branchId ?? null}
              currentBranchId={
                user.workingBranchId && user.workingBranchId !== ALL_BRANCHES
                  ? user.workingBranchId
                  : null
              }
            />
          </header>

          {/* Захиалгын/мэдэгдлийн анхааруулга — байхгүй үед мөр бүхэлдээ нуугдана. */}
          <div className="flex flex-col gap-3 px-4 pt-3 empty:hidden sm:flex-row sm:items-stretch sm:px-6 lg:px-8">
            <SubscriptionBanner
              locked={subState.locked}
              isTrial={subState.active?.isTrial ?? false}
              daysLeft={subState.active?.daysLeft ?? 0}
              expiresAt={subState.active?.expiresAt ?? null}
              expiringSoon={subState.expiringSoon}
              hasPendingPayment={subState.hasPendingPayment}
              isOwner={user.isOwner}
              className="flex-1 min-w-0"
            />
            <WebPushBar
              target="user"
              description="засварын хуудас, цаг захиалгын мэдэгдэл"
              className="shrink-0 self-stretch"
            />
          </div>

          <main className="flex-1 flex flex-col min-w-0">{children}</main>
          {showShopNameGate ? <ShopNameGate currentName={shopNameRow.name} /> : null}
          {showServiceKeysGate ? (
            <ServiceKeysGate
              keys={serviceKeyChoices.keys}
              initialSelected={serviceKeyChoices.selectedIds}
            />
          ) : null}
        </div>
      </div>
    </ToastProvider>
  );
}
