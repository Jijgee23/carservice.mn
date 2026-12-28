import { prisma } from "@/lib/prisma";
import { setBypassContext } from "@/lib/tenant-context";

/**
 * GET /api/health — гадны uptime monitor-т зориулсан эрүүл мэндийн шалгалт.
 * `/api/v1/app/health`-ээс ялгаатай нь (тэр нь зориуд DB-д хүрдэггүй сүлжээний probe) энэ нь DB-д
 * `SELECT 1` хийж, хүрч чадахгүй бол 503 буцаана — "апп асаалттай ч DB унасан" төлөвийг барина.
 * Нийтэд нээлттэй; хариунд дотоод мэдээлэл (алдааны текст, хувилбар) гаргахгүй.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  // Аль ч tenant-д хамаарахгүй нэг мөр raw query — RLS context шаардлагатай тул bypass.
  setBypassContext();
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json(
      { ok: true, db: "up", ms: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[health] database check failed:", error instanceof Error ? error.name : "UnknownError");
    return Response.json(
      { ok: false, db: "down" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
