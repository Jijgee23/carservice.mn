import { enforceRateLimit, jsonError, jsonOk } from "@/lib/api";
import { issuePhoneOtp } from "@/lib/auth/otp";
import { normalizePhone } from "@/lib/phone";
import { sendOtpSms } from "@/lib/sms";
import { setBypassContext } from "@/lib/tenant-context";
import { ipOrNull } from "@/lib/rate-limit";

// POST /api/v1/app/auth/request-otp  { phone }
// Эцсийн хэрэглэгчийн утсанд нэвтрэх OTP илгээнэ.
export async function POST(req: Request) {
  // Нэвтрэхээс өмнө — session/tenant хараахан байхгүй.
  setBypassContext();

  const limited = enforceRateLimit(req, "app-otp", {
    limit: 5,
    windowMs: 10 * 60_000,
  });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "JSON body шаардлагатай.");
  }
  const phone = normalizePhone(
    typeof (body as { phone?: unknown })?.phone === "string"
      ? ((body as { phone: string }).phone)
      : "",
  );
  if (!phone) return jsonError(400, "Утасны дугаар буруу.");

  const userAgent = req.headers.get("user-agent");
  const ip = ipOrNull(req.headers);

  let sent = false;
  try {
    const { code } = await issuePhoneOtp({
      phone,
      type: "CONSUMER_LOGIN",
      userAgent,
      ip,
    });
    sent = await sendOtpSms(code, "CONSUMER_LOGIN", phone);
  } catch (e) {
    return jsonError(429, e instanceof Error ? e.message : "Код илгээхэд алдаа.");
  }
  // Прод дээр SMS gateway унасан үед «илгээлээ» гэж хариулахгүй (dev-д gateway тохируулаагүй байж болно — /system/otp-оос харна).
  if (!sent && process.env.NODE_ENV === "production") {
    return jsonError(502, "Баталгаажуулах код илгээгдсэнгүй. Түр хүлээгээд дахин оролдоно уу.");
  }

  return jsonOk({ ok: true });
}
