// Хэрэглэгчийн (Account) аппын нэвтрэлтийн түүх — verify-otp / login-password амжилттай болох бүрд нэг мөр.
// Төхөөрөмжийн талбарыг (type, brand, model, os, osVersion) апп body-д илгээвэл хадгална; илгээгээгүй хуучин апп-д
// зөвхөн user-agent, IP бүртгэгдэнэ. Хэзээ ч throw хийхгүй: түүх бичих алдаа нэвтрэлтийг унагаах ёсгүй.
// Дуудагч bypass context тавьсан байх ёстой (Account глобал объект).

import { parseAccountLoginDevice } from "@/lib/auth/login-device";
import { prisma } from "@/lib/prisma";
import { ipOrNull } from "@/lib/rate-limit";

/** Түүхийг хэр удаан хадгалах вэ — үүнээс хуучныг тухайн Account дараа нэвтрэхэд цэвэрлэнэ. */
export const ACCOUNT_LOGIN_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

export async function recordAccountLogin(
  accountId: string,
  method: "OTP" | "PASSWORD",
  body: unknown,
  req: Request,
): Promise<void> {
  try {
    const device = parseAccountLoginDevice(body);
    await prisma.accountLogin.create({
      data: {
        accountId,
        method,
        deviceType: device.type,
        deviceBrand: device.brand,
        deviceModel: device.model,
        deviceOs: device.os,
        deviceOsVersion: device.osVersion,
        userAgent: req.headers.get("user-agent")?.slice(0, 500) ?? null,
        ip: ipOrNull(req.headers),
      },
      select: { id: true },
    });
    await prisma.accountLogin.deleteMany({
      where: { accountId, createdAt: { lt: new Date(Date.now() - ACCOUNT_LOGIN_RETENTION_MS) } },
    });
  } catch (e) {
    console.error("[account-login] could not record login", e);
  }
}
