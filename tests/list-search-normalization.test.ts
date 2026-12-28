// Жагсаалтын хайлт дугаар/утсыг нормчилдог эсэх: захиалга, машин, харилцагчийн
// текст хайлт. Түүхий clause хэвээр үлдэж, нормчилсон clause НЭМЭГДЭНЭ.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  customerRelationSearchClauses,
  customerTextSearchClauses,
} from "../lib/customers/customer-search";
import {
  normalizedPhoneSearchTerm,
  normalizedPlateSearchTerm,
} from "../lib/list-search-terms";
import { buildOrderListWhere, type OrderListQuery } from "../lib/orders/order-list-query";
import { buildVehicleListWhere, type VehicleListQuery } from "../lib/vehicles/vehicle-list-query";

// Кирилл үсгийг escape-ээр бичнэ — латин төстэй үсэгтэй андуурахгүйн тулд.
const CYR_ABC = "\u0410\u0412\u0421"; // АВС
const CYR_UBA = "\u0423\u0411\u0410"; // УБА
const CYR_UBA_LOWER = "\u0443\u0431\u0430"; // уба
const CANON = `1234${CYR_UBA}`;

function orderOr(q: string): unknown[] {
  const where = buildOrderListWhere({ q } as OrderListQuery, { tenantId: "t1", readWhere: {} });
  return ((where.AND as unknown[])[1] as { OR: unknown[] }).OR;
}

function vehicleOr(q: string): unknown[] {
  const where = buildVehicleListWhere(
    { q, page: 1, pageSize: 20, skip: 0, take: 20 } as VehicleListQuery,
    { tenantId: "t1" },
  );
  return where.OR as unknown[];
}

const has = (clauses: unknown[], clause: unknown) =>
  clauses.some((c) => JSON.stringify(c) === JSON.stringify(clause));

const insensitive = (contains: string) => ({ contains, mode: "insensitive" });

test("plate term: Latin look-alikes, space, dash and lower case all reach the canonical form", () => {
  assert.equal(normalizedPlateSearchTerm("1234ABC"), `1234${CYR_ABC}`);
  assert.equal(normalizedPlateSearchTerm("1234abc"), `1234${CYR_ABC}`);
  assert.equal(normalizedPlateSearchTerm(`1234 ${CYR_UBA}`), CANON);
  assert.equal(normalizedPlateSearchTerm(`1234-${CYR_UBA}`), CANON);
  assert.equal(normalizedPlateSearchTerm(`1234${CYR_UBA_LOWER}`), CANON);
});

test("plate term: already canonical, digits-only or empty needs no extra clause", () => {
  assert.equal(normalizedPlateSearchTerm(CANON), null);
  assert.equal(normalizedPlateSearchTerm("1234"), null);
  assert.equal(normalizedPlateSearchTerm("   "), null);
  assert.equal(normalizedPlateSearchTerm("--"), null);
  assert.equal(normalizedPlateSearchTerm(undefined), null);
});

test("plate term: only look-alike Latin letters convert (normalizePlate rule) — U stays Latin", () => {
  assert.equal(normalizedPlateSearchTerm("1234uba"), "1234U\u0412\u0410");
});

test("phone term: dashes and spaces are stripped; plain or digit-less text needs no extra clause", () => {
  assert.equal(normalizedPhoneSearchTerm("9911-2233"), "99112233");
  assert.equal(normalizedPhoneSearchTerm("9911 2233"), "99112233");
  assert.equal(normalizedPhoneSearchTerm("99112233"), null);
  assert.equal(normalizedPhoneSearchTerm("\u0411\u0430\u0442 \u0414\u043e\u0440\u0436"), null);
  assert.equal(normalizedPhoneSearchTerm(""), null);
});

test("phone term: country code is NOT stripped (mirrors the customers list reference)", () => {
  assert.equal(normalizedPhoneSearchTerm("+976 99112233"), "+97699112233");
  assert.equal(normalizedPhoneSearchTerm("976-99112233"), "97699112233");
});

test("customer text search: dashed phone keeps the raw clause and adds the stripped one", () => {
  assert.deepEqual(customerTextSearchClauses("9911-2233"), [
    { fullName: { contains: "9911-2233", mode: "insensitive" } },
    { phone: { contains: "9911-2233" } },
    { phone: { contains: "99112233" } },
  ]);
  assert.ok(
    has(
      customerRelationSearchClauses("9911 2233", (customer) => ({ customer })),
      { customer: { phone: { contains: "99112233" } } },
    ),
  );
});

test("customer text search: a plain query gains no extra phone clause", () => {
  assert.deepEqual(customerTextSearchClauses("99112233"), [
    { fullName: { contains: "99112233", mode: "insensitive" } },
    { phone: { contains: "99112233" } },
  ]);
  const name = customerTextSearchClauses("\u0411\u0430\u0442");
  assert.equal(name.filter((c) => "phone" in c).length, 1);
});

test("orders: Latin / spaced / dashed / lower-case plate adds canonical snapshot + vehicle clauses", () => {
  for (const [q, canon] of [
    ["1234ABC", `1234${CYR_ABC}`],
    [`1234 ${CYR_UBA}`, CANON],
    [`1234-${CYR_UBA}`, CANON],
    [`1234${CYR_UBA_LOWER}`, CANON],
  ]) {
    const or = orderOr(q);
    // raw clauses survive
    assert.ok(has(or, { plateSnapshot: insensitive(q) }), q);
    assert.ok(has(or, { vehicle: { plate: insensitive(q) } }), q);
    // canonical clauses are added
    assert.ok(has(or, { plateSnapshot: insensitive(canon) }), q);
    assert.ok(has(or, { vehicle: { plate: insensitive(canon) } }), q);
  }
});

test("orders: canonical plate or plain digits add no extra plate clause", () => {
  for (const q of [CANON, "1234"]) {
    const s = JSON.stringify(orderOr(q));
    assert.equal((s.match(/"plateSnapshot"/g) ?? []).length, 1, q);
    assert.equal((s.match(/"vehicle":\{"plate"/g) ?? []).length, 1, q);
  }
});

test("orders: dashed phone matches the customer's stored digits", () => {
  const or = orderOr("9911-2233");
  assert.ok(has(or, { customer: { phone: { contains: "9911-2233" } } }));
  assert.ok(has(or, { customer: { phone: { contains: "99112233" } } }));
  const plain = orderOr("99112233");
  assert.equal(plain.filter((c) => JSON.stringify(c).includes('"phone"')).length, 1);
});

test("orders: the dedicated plate filter is normalised the same way", () => {
  const where = buildOrderListWhere({ plate: "1234-abc" } as OrderListQuery, {
    tenantId: "t1",
    readWhere: {},
  });
  assert.deepEqual((where.AND as unknown[]).at(-1), {
    OR: [
      { plateSnapshot: insensitive("1234-abc") },
      { vehicle: { plate: insensitive("1234-abc") } },
      { plateSnapshot: insensitive(`1234${CYR_ABC}`) },
      { vehicle: { plate: insensitive(`1234${CYR_ABC}`) } },
    ],
  });
});

test("vehicles: Latin / spaced / dashed / lower-case plate adds the canonical plate clause", () => {
  for (const [q, canon] of [
    ["1234ABC", `1234${CYR_ABC}`],
    [`1234 ${CYR_UBA}`, CANON],
    [`1234-${CYR_UBA}`, CANON],
    [`1234${CYR_UBA_LOWER}`, CANON],
  ]) {
    const or = vehicleOr(q);
    assert.ok(has(or, { vehicle: { plate: insensitive(q) } }), q);
    assert.ok(has(or, { vehicle: { plate: insensitive(canon) } }), q);
  }
});

test("vehicles: canonical plate adds nothing; dashed phone reaches the owner's digits", () => {
  assert.deepEqual(vehicleOr(CANON), [
    { vehicle: { plate: insensitive(CANON) } },
    { vehicle: { make: insensitive(CANON) } },
    { vehicle: { model: insensitive(CANON) } },
    { vehicle: { vin: insensitive(CANON) } },
    { customer: { fullName: insensitive(CANON) } },
    { customer: { phone: { contains: CANON } } },
  ]);
  const or = vehicleOr("9911-2233");
  assert.ok(has(or, { customer: { phone: { contains: "9911-2233" } } }));
  assert.ok(has(or, { customer: { phone: { contains: "99112233" } } }));
});
