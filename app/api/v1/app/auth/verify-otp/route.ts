import { enforceRateLimit, jsonError, jsonOk } from "@/lib/api";
import { LOGIN_WINDOW_MS } from "@/lib/rate-limit";
import { recordAccountLogin } from "@/lib/auth/account-login-log";
import { issueAccountSession, wantsRefreshSession } from "@/lib/auth/account-session-issue";
import { finishAccountLogin } from "@/lib/auth/account-password";
import { verifyPhoneOtp } from "@/lib/auth/otp";
import { normalizePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { setBypassContext } from "@/lib/tenant-context";

// POST /api/v1/app/auth/verify-otp  { phone, code, name?, supportsRefresh?, type?, brand?, model?, os?, osVersion? } → accessToken (+ refreshToken)
export async function POST(req: Request) {
  const limited = enforceRateLimit(req, "app-verify-otp", { limit: 30, windowMs: LOGIN_WINDOW_MS });
  if (limited) return limited;

  // Нэвтрэхээс өмнө — session/tenant хараахан байхгүй, Account глобал объект.
  setBypassContext();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "JSON body шаардлагатай.");
  }
  const b = body as { phone?: unknown; code?: unknown; name?: unknown };
  const phone = normalizePhone(typeof b.phone === "string" ? b.phone : "");
  const code = typeof b.code === "string" ? b.code.trim() : "";
  const name = typeof b.name === "string" ? b.name.trim() : "";

  if (!phone) return jsonError(400, "Утасны дугаар буруу.");
  if (!/^\d{6}$/.test(code)) return jsonError(400, "6 оронтой код шаардлагатай.");

  const result = await verifyPhoneOtp({ phone, type: "CONSUMER_LOGIN", code });
  if (!result.ok) {
    const msg =
      result.reason === "expired"
        ? "Кодны хугацаа дууссан."
        : result.reason === "too_many_attempts"
          ? "Хэт олон удаа буруу оролдсон."
          : "Код буруу байна.";
    return jsonError(401, msg);
  }

  const found = await prisma.account.findUnique({ where: { phone } });
  if (found && !found.isActive) {
    return jsonError(403, "Энэ дугаар түр хаагдсан байна.");
  }
  let reactivated = false;
  let account: { id: string; phone: string; name: string | null; passwordHash: string | null; tokenVersion: number };
  if (!found) {
    account = await prisma.account.create({
      data: { phone, name: name || null, lastLoginAt: new Date() },
    });
  } else {
    reactivated = Boolean(found.deactivatedAt);
    // Сэргээх үед tokenVersion нэмэгдэнэ (хуучин token-ууд хүчингүй) — шинэ хувилбараар олгоно.
    account = await finishAccountLogin(found.id, { name: name && !found.name ? name : null });
  }

  // supportsRefresh: true → хугацаатай accessToken + refreshToken; үгүй бол өмнөх хугацаагүй token (хуучин апп).
  const tokens = await issueAccountSession(account, wantsRefreshSession(body) ? "refresh" : "legacy", req);
  // Нэвтрэлтийн түүх (төхөөрөмжийн төрөл/марк/model/OS — апп илгээвэл). Алдаа гарсан ч нэвтрэлтийг унагаахгүй.
  await recordAccountLogin(account.id, "OTP", body, req);

  return jsonOk({
    ...tokens,
    reactivated,
    account: { id: account.id, phone: account.phone, name: account.name, hasPassword: Boolean(account.passwordHash) },
  });
}
