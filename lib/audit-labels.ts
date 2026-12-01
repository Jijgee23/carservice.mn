// Аудит логийн хүнд уншигдах шошго — `/dashboard/audit` (тенант) ба `/system/audit` (систем) хуваалцана.

import type { ChipTone } from "@/app/_components/landing-ops-ui";
import type { EntityType } from "@/lib/audit";

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  CREATE: "Үүсгэсэн",
  UPDATE: "Шинэчлэсэн",
  DELETE: "Устгасан",
  STATUS_CHANGE: "Статус",
  PAYMENT_CHANGE: "Төлбөр",
  STOCK_CHANGE: "Нөөц",
  ITEM_ADDED: "Мөр нэмсэн",
  ITEM_REMOVED: "Мөр устгасан",
  ITEM_UPDATED: "Мөр зассан",
  ITEM_CANCELLED: "Мөр цуцалсан",
  ITEM_STATUS_CHANGE: "Мөрийн явц",
  LOGIN: "Нэвтэрсэн",
  LOGOUT: "Гарсан",
  OTHER: "Бусад",
};

export const AUDIT_ACTION_TONE: Record<string, ChipTone> = {
  CREATE: "ok",
  UPDATE: "accent",
  DELETE: "danger",
  STATUS_CHANGE: "accent",
  PAYMENT_CHANGE: "warn",
  STOCK_CHANGE: "neutral",
  ITEM_ADDED: "ok",
  ITEM_REMOVED: "danger",
  ITEM_UPDATED: "accent",
  ITEM_CANCELLED: "danger",
  ITEM_STATUS_CHANGE: "accent",
  LOGIN: "neutral",
  LOGOUT: "neutral",
  OTHER: "neutral",
};

export const AUDIT_ENTITY_LABEL: Record<EntityType, string> = {
  ServiceOrder: "Засварын хуудас",
  Service: "Үйлчилгээ",
  Customer: "Үйлчлүүлэгч",
  Vehicle: "Машин",
  User: "Ажилтан",
  Branch: "Салбар",
  Category: "Ангилал",
  Unit: "Нэгж",
  Tenant: "Байгууллага",
  Role: "Үүрэг",
  DiagnosticTemplate: "Оношилгооны загвар",
  DiagnosticReport: "Оношилгооны тайлан",
  Appointment: "Цаг захиалга",
  Notification: "Мэдэгдэл",
  CashTransaction: "Кассын бичлэг",
  CashTransactionType: "Кассын төрөл",
  CashSession: "Кассын ээлж",
  PostpaidSettlement: "Тооцоо нийлэлт",
  PaymentAccount: "Төлбөрийн арга",
  StockCount: "Барааны тооллого",
};

/** SystemAuditLog-ийн `entity` утгууд (lib/system/audit.ts-ийг дуудагчид). */
export const SYSTEM_AUDIT_ENTITY_LABEL: Record<string, string> = {
  Tenant: "Байгууллага",
  Subscription: "Subscription",
  PlanTrialSetting: "Туршилтын тохиргоо",
};

export function auditEntityLabel(entity: string): string {
  return (
    (AUDIT_ENTITY_LABEL as Record<string, string>)[entity] ??
    SYSTEM_AUDIT_ENTITY_LABEL[entity] ??
    entity
  );
}

export function toOptions(map: Record<string, string>) {
  return Object.entries(map).map(([value, label]) => ({ value, label }));
}

export function fmtAuditDate(d: Date): string {
  return d.toLocaleString("mn-MN", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
