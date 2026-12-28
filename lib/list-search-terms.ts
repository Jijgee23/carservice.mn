// Жагсаалтын текст хайлтын НЭМЭЛТ (нормчилсон) нэр томьёо — нэг газар.
// Дуудагч нь түүхий `q`-ээр хайдаг clause-уудаа хэвээр үлдээгээд, эндээс
// null биш утга ирвэл ижил OR-д нэмэлт clause болгон залгана. Дүрэм нь
// `lib/customers/customer-list-query.ts` (лавлагаа хэрэгжүүлэлт)-тэй ижил:
// дугаар → `normalizePlate`, утас → зай/зураасыг хасна (улсын код 976-г
// ХАСАХГҮЙ — лавлагаа ч хасдаггүй). Pure — Prisma/env/auth байхгүй.

import { normalizePlate } from "@/lib/vehicle-plate";

/**
 * Хадгалагдсан дугаар канон (том үсэг, зай/зураасгүй, латин төстэй үсэг →
 * кирилл) тул хайлтыг ижил хэлбэрт оруулна. Түүхий текстээс ялгаагүй эсвэл
 * хоосон бол null (нэмэлт clause хэрэггүй).
 */
export function normalizedPlateSearchTerm(q: string | null | undefined): string | null {
  const t = (q ?? "").trim();
  const plate = normalizePlate(t);
  return plate && plate !== t ? plate : null;
}

/**
 * Утасны хайлт: зай, зураасыг хасна ("9911-2233" → "99112233"). Цифргүй,
 * эсвэл түүхий текстээс ялгаагүй бол null.
 */
export function normalizedPhoneSearchTerm(q: string | null | undefined): string | null {
  const t = (q ?? "").trim();
  const digits = t.replace(/[\s-]/g, "");
  return /\d/.test(digits) && digits !== t ? digits : null;
}
