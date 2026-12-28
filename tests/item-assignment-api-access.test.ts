// tests/item-assignment-api-access.test.ts — "item" горимын мөрийн засварчин mobile API-аар өөрийн захиалгаа
// (тайлан, төлбөр, QPay, мөрийн түүх) харна: эрх шалгах газар бүр items.assignedToId-г ачаална.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";

process.env.DATABASE_URL ??= "postgresql://unused/unused";
process.env.SESSION_SECRET ??= "unit-test-placeholder-secret-value-not-real-00";

const src = (rel: string) => readFile(new URL(`../${rel}`, import.meta.url), "utf8").then((s) => s.replace(/\r\n/g, "\n"));
const ITEMS = /items: \{ select: \{ assignedToId: true \} \}/;

test("canViewOrder: an own-scope line mechanic sees the order only when the items are loaded", async () => {
  const { canViewOrder } = await import("../lib/auth/order-access");
  const mechanic = { id: "u1", isOwner: false, role: { permissions: ["orders.viewOwn"] } } as never;
  const order = { assignedToId: "boss", items: [{ assignedToId: "u2" }, { assignedToId: "u1" }] };
  assert.equal(canViewOrder(mechanic, order), true);
  assert.equal(canViewOrder(mechanic, { assignedToId: "boss" }), false, "without items only the header master counts");
  assert.equal(canViewOrder(mechanic, { assignedToId: "boss", items: [{ assignedToId: "u2" }] }), false);
});

test("mobile read paths load the line mechanics for the access check", async () => {
  for (const f of [
    "app/api/v1/diagnostics/reports/[id]/route.ts",
    "app/api/v1/diagnostics/reports/[id]/pdf/route.ts",
    "app/api/v1/orders/[id]/qpay/route.ts",
  ]) {
    assert.match(await src(f), ITEMS, f);
  }
  const payments = await src("lib/orders/order-payment-commands.ts");
  const list = payments.slice(payments.indexOf("export async function listOrderPaymentsCommand"));
  assert.match(list.slice(0, list.indexOf("canViewOrder(")), ITEMS);
  const items = await src("lib/orders/order-item-commands.ts");
  const history = items.slice(items.indexOf("export async function listCancelledOrderItems"));
  assert.match(history.slice(0, history.indexOf("canViewOrderItemHistory(")), ITEMS);
});

test("diagnostics GET keeps its response shape (items are only for the access check)", async () => {
  const s = await src("app/api/v1/diagnostics/reports/[id]/route.ts");
  assert.match(s, /order: orderOut/);
  assert.doesNotMatch(s, /return jsonOk\(\{ report \}\)/);
});
