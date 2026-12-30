/**
 * Мобайл API-ийн нэвтрэлт амжилттай болсон үед буцаах хариу (access + refresh
 * token + хэрэглэгчийн мэдээлэл). Нууц үгээр нэвтрэх (`/auth/login`) болон
 * аккаунт идэвхжүүлэх (`/auth/activate`) хоёул ижил payload буцаахын тулд энд
 * нэгтгэв — хоёр газар салангид бичигдэж зөрөхөөс сэргийлнэ.
 */

import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  signApiToken,
} from "@/lib/auth/api-token";
import { resolveEffectiveRole } from "@/lib/auth/load-effective";
import { ipOrNull } from "@/lib/rate-limit";
import { createHash } from "node:crypto";
import type { LoginDevice } from "@/lib/auth/login-device";
import {
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  issueRefreshToken,
} from "@/lib/auth/refresh-token";
import { registerDevice } from "@/lib/devices";
import { prisma } from "@/lib/prisma";

/**
 * Push бүртгэл (тусдаа POST /devices дуудалт шаардлагагүй): аппын install id (body.deviceId) ирсэн бол түүгээр,
 * үгүй бол ижил FCM token-той Device-ээр, эсвэл token-оос тогтвортой id үүсгэнэ. registerDevice эзнийг энэ
 * ажилтанд шилжүүлж, token-ийг өөр мөрөөс цэвэрлэнэ. Буцаах Device.id-г session-д холбож, logout устгана.
 */
async function registerLoginDevice(userId: string, device: LoginDevice): Promise<string> {
  // The app's own install id wins (same key its POST /devices token refresh uses → one phone, one row).
  const existing = device.deviceId
    ? null
    : await prisma.device.findFirst({ where: { firebaseToken: device.fcm }, select: { deviceId: true } });
  const deviceId = device.deviceId ?? existing?.deviceId ?? `fcm-${createHash("sha256").update(device.fcm).digest("hex").slice(0, 32)}`;
  // Device (push) keeps one display string each: "samsung SM-S918B", "Android 14".
  const model = device.brand && !device.model.toLowerCase().includes(device.brand.toLowerCase()) ? `${device.brand} ${device.model}` : device.model;
  const os = device.osVersion && !device.os.includes(device.osVersion) ? `${device.os} ${device.osVersion}` : device.os;
  const row = await registerDevice({ userId }, { deviceId, platform: device.type, firebaseToken: device.fcm, model, os });
  return row.id;
}

export type ApiLoginUser = {
  id: string;
  /** Бүртгэлд заавал биш — имэйлгүй ажилтан/эзэнд null. */
  email: string | null;
  firstName: string;
  lastName: string;
  phone: string;
  isOwner: boolean;
  tenantId: string;
  branchId: string | null;
  tenant: { id: string; name: string };
  role: {
    id: string;
    name: string;
    permissions: unknown;
    isActive?: boolean;
    /** Систем админ байгууллагад өөрчлөхийг зөвшөөрсөн эрх (EFFECTIVE_ROLE_SELECT). */
    tenantEditablePermissions?: string[];
  } | null;
  /** Ажилтны хязгаарлалт (User.deniedPermissions). */
  deniedPermissions?: string[];
};

function asCodes(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function requestMeta(req: Request): {
  userAgent: string | null;
  ip: string | null;
} {
  const userAgent = req.headers.get("user-agent");
  const ip =
    ipOrNull(req.headers);
  return { userAgent, ip };
}

/**
 * Access token (богино настай) + refresh token (DB-д бүртгэгдсэн) үүсгэж,
 * клиентэд буцаах JSON объектыг бүрдүүлнэ.
 */
export async function buildApiLoginResponse(
  user: ApiLoginUser,
  req: Request,
  /** POST /auth/login: the device / location to record on the session and the FCM token to register. */
  device?: LoginDevice | null,
): Promise<Record<string, unknown>> {
  const { userAgent, ip } = requestMeta(req);
  // D-180: the refresh token is issued first so its id can be embedded in
  // the access token as `refreshTokenId` (`rtid` claim) below.
  const {
    id: refreshTokenId,
    token: refreshToken,
    expiresAt: refreshExpiresAt,
  } = await issueRefreshToken({
    userId: user.id,
    userAgent,
    ip,
    device: device
      ? {
          deviceType: device.type,
          deviceModel: device.model,
          deviceOs: device.os,
          deviceBrand: device.brand,
          deviceOsVersion: device.osVersion,
          latitude: device.latitude,
          longitude: device.longitude,
          pushDeviceId: await registerLoginDevice(user.id, device),
        }
      : null,
  });

  // Апп-д харагдах эрх = ҮР ДҮНТЭЙ эрх (роль + байгууллагын override − ажилтны хязгаарлалт),
  // GET /me болон бусад API-ийн шалгалттай яг ижил. Дуудагч route-ууд bypass context-тэй.
  const effectiveRole = user.role
    ? await resolveEffectiveRole({
        isOwner: user.isOwner,
        tenantId: user.tenantId,
        deniedPermissions: user.deniedPermissions ?? [],
        role: {
          id: user.role.id,
          name: user.role.name,
          isActive: user.role.isActive !== false,
          permissions: asCodes(user.role.permissions),
          tenantEditablePermissions: user.role.tenantEditablePermissions ?? [],
        },
      })
    : null;

  const accessToken = await signApiToken({
    userId: user.id,
    tenantId: user.tenantId,
    isOwner: user.isOwner,
    refreshTokenId,
  });

  return {
    accessToken,
    accessTokenExpiresInSeconds: ACCESS_TOKEN_MAX_AGE_SECONDS,
    // Backwards-compat alias
    expiresInSeconds: ACCESS_TOKEN_MAX_AGE_SECONDS,
    refreshToken,
    refreshTokenExpiresInSeconds: REFRESH_TOKEN_MAX_AGE_SECONDS,
    refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      isOwner: user.isOwner,
      role: effectiveRole
        ? { id: effectiveRole.id, name: effectiveRole.name, permissions: effectiveRole.permissions }
        : null,
      branchId: user.branchId,
      tenant: { id: user.tenant.id, name: user.tenant.name },
    },
  };
}
