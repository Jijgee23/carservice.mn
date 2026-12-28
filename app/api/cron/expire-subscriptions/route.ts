import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/cron-auth";
import { prisma } from "@/lib/prisma";
import { confirmSubscriptionPayment } from "@/lib/subscription-payments";
import { setBypassContext } from "@/lib/tenant-context";

/**
 * Хугацаа дууссан subscription-уудыг автоматаар EXPIRED болгоно.
 *
 * `endsAt <= now` бөгөөд статус нь TRIAL/ACTIVE байгаа бүх subscription-ыг
 * EXPIRED болгоно. Өөр идэвхтэй төлбөртэй багцгүй болсон тенантын `plan`-ыг
 * FREE болгоно (FREE үргэлж үнэгүй — түгжихгүй, лимит нь л буурна).
 *
 * Мөн PENDING SubscriptionPayment-ийг 30 минутаас илүү уртассан үед CANCELLED
 * болгоно — QPay invoice бүр төгсөж байгааг тэмдэглэхэд хэрэгтэй. Цуцлахаас ӨМНӨ
 * QPay-ээс төлөвийг шалгана: callback алдагдсан (жишээ нь restart-ийн үеэр) бөгөөд
 * харилцагч хуудсаа хаасан бол төлсөн мөнгө нь энд л баригдаж багц идэвхжинэ.
 *
 * Cron шууд гадуурх (Vercel cron, QStash, cron-job.org) дуудна. Bearer secret
 * шалгаж нэвтрэхгүй бол 401.
 *
 * Setup: env-д `CRON_SECRET=<random>` тогтоо. Vercel Cron-аас дуудаж байгаа бол
 * `Authorization: Bearer <CRON_SECRET>` нэмж тавина.
 */
export async function POST(req: Request) {
  return run(req);
}

// GET-ыг бас зөвшөөрөв (зарим cron service зөвхөн GET дэмждэг — secret нь
// GET-д ч Authorization header-ээр ирнэ, URL-ээр биш, S17-аас хойш).
export async function GET(req: Request) {
  return run(req);
}

async function run(req: Request) {
  const denied = verifyCronSecret(req);
  if (denied) return denied;
  // Бүх tenant дундуур bulk update хийдэг cron тул RLS-г тойрч гарна.
  setBypassContext();

  const now = new Date();

  // Хуучирсан PENDING төлбөрүүд: QPay төлөгдсөн гэвэл идэвхжүүлнэ, төлөгдөөгүй гэвэл цуцална.
  // Шалгалт өөрөө унасан (QPay хүрэхгүй) бол PENDING хэвээр үлдээж дараагийн ажиллагаанд дахин
  // шалгана; 24 цагаас хэтэрсэн бол ямар ч тохиолдолд цуцална (мөнхийн PENDING үлдээхгүй).
  // Доорх EXPIRED/FREE алхмаас ӨМНӨ — шинээр идэвхжсэн багцыг тэд харна.
  const stalePayments = await prisma.subscriptionPayment.findMany({
    where: { status: "PENDING", createdAt: { lte: new Date(now.getTime() - 30 * 60 * 1000) } },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: { id: true, qpayInvoiceId: true, createdAt: true },
  });
  const giveUpBefore = now.getTime() - 24 * 60 * 60 * 1000;
  const cancelPaymentIds: string[] = [];
  let reconciledPayments = 0;
  for (const p of stalePayments) {
    if (!p.qpayInvoiceId) {
      cancelPaymentIds.push(p.id);
      continue;
    }
    let result: { ok: boolean; paid: boolean };
    try {
      result = await confirmSubscriptionPayment(p.id);
    } catch {
      result = { ok: false, paid: false };
    }
    if (result.paid) reconciledPayments++;
    else if (result.ok || p.createdAt.getTime() <= giveUpBefore) cancelPaymentIds.push(p.id);
  }

  // EXPIRED болох гэж буй subscription-уудын тенантууд — доор FREE рүү буулгана.
  const expiringTenantIds = (
    await prisma.subscription.findMany({
      where: { status: { in: ["TRIAL", "ACTIVE"] }, endsAt: { lte: now } },
      select: { tenantId: true },
      distinct: ["tenantId"],
    })
  ).map((s) => s.tenantId);

  const [expiredSubs, expiredPayments] = await Promise.all([
    prisma.subscription.updateMany({
      where: {
        status: { in: ["TRIAL", "ACTIVE"] },
        endsAt: { lte: now },
      },
      data: { status: "EXPIRED" },
    }),
    cancelPaymentIds.length === 0
      ? Promise.resolve({ count: 0 })
      : prisma.subscriptionPayment.updateMany({
          where: { id: { in: cancelPaymentIds }, status: "PENDING" },
          data: { status: "CANCELLED" },
        }),
  ]);

  // Төлбөртэй багц дууссан ба өөр идэвхтэй төлбөртэй багцгүй тенантыг FREE
  // рүү буулгана — түгжихгүй, зөвхөн лимит нь FREE-ийнх болно. Зөвхөн энэ
  // удаа subscription нь дууссан тенантуудад хамаарна (super admin-ий
  // subscription-гүйгээр гараар тавьсан багцад хүрэхгүй).
  const downgraded =
    expiringTenantIds.length === 0
      ? { count: 0 }
      : await prisma.tenant.updateMany({
          where: {
            id: { in: expiringTenantIds },
            plan: { not: "FREE" },
            subscriptions: {
              none: {
                plan: { not: "FREE" },
                status: { in: ["TRIAL", "ACTIVE"] },
                startsAt: { lte: now },
                OR: [{ endsAt: null }, { endsAt: { gt: now } }],
              },
            },
          },
          data: { plan: "FREE" },
        });

  return NextResponse.json({
    ok: true,
    expiredSubscriptions: expiredSubs.count,
    downgradedToFree: downgraded.count,
    cancelledPendingPayments: expiredPayments.count,
    reconciledPaidPayments: reconciledPayments,
    ranAt: now.toISOString(),
  });
}
