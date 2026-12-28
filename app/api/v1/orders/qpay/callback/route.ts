import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/api";
import { reconcileOrderQPayPayment } from "@/lib/order-payments";
import { setBypassContext } from "@/lib/tenant-context";

/**
 * Засварын хуудасны QPay төлбөрийн callback. Invoice үүсгэхдээ callback_url-д
 * `?payment_id=<OrderPayment.id>` нэмж өгдөг (lib/orders/order-payment-commands.ts) —
 * төлбөр хийгдсэний дараа QPay энэ рүү (GET эсвэл POST) дуудна. Ингэснээр ажилтан
 * QR-ын дэлгэцээ хаасан байсан ч төлбөр шууд бүртгэгдэнэ (өмнө нь хэн нэгэн
 * «шалгах» дарах хүртэл захиалга төлөгдөөгүй харагддаг байсан).
 *
 * Callback-ийн агуулгад НАЙДАХГҮЙ: `reconcileOrderQPayPayment` нь тухайн
 * байгууллагын QPay-ээс checkPayment-ээр бие даан (дүнтэй нь) баталгаажуулдаг тул
 * хуурамч дуудлага төлбөр бүртгэж чадахгүй.
 */
async function handle(req: Request): Promise<NextResponse> {
  const url = new URL(req.url);
  const paymentId = url.searchParams.get("payment_id") ?? url.searchParams.get("paymentId");
  if (!paymentId) {
    return NextResponse.json({ ok: false, error: "payment_id required" }, { status: 400 });
  }
  // Хуурамч дуудлага төлбөр бүртгэхгүй ч QPay.checkPayment-ийг дахин дахин өдөөж
  // upstream квотыг шавхахаас сэргийлнэ. QPay-ийн IP хуваалцагдсан тул id-аар.
  const limited = enforceRateLimit(req, "qpay-cb-order", { limit: 10, windowMs: 60_000 }, paymentId);
  if (limited) return limited;
  // tenantId нь paymentId-аар DB-ээс уншигдах хүртэл тодорхойгүй.
  setBypassContext();

  const result = await reconcileOrderQPayPayment(paymentId);
  // Бусад QPay callback-тай ижил: алдаа гарсан ч 200-аар хүлээн авсныг илтгэнэ.
  return NextResponse.json({ ok: result.ok, paid: result.paid });
}

export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
