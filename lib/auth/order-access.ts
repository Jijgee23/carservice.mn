import type { PermissionCode } from "./permissions";

export type OrderAccessUser = {
  id: string;
  isOwner: boolean;
  role?: { permissions: string[] } | null;
};

export type OrderAccessScope = "none" | "own" | "branch";

function has(
  user: Pick<OrderAccessUser, "isOwner" | "role">,
  code: PermissionCode,
): boolean {
  return user.isOwner || Boolean(user.role?.permissions.includes(code));
}

export function orderViewScope(
  user: Pick<OrderAccessUser, "isOwner" | "role">,
): OrderAccessScope {
  if (user.isOwner || has(user, "orders.view")) return "branch";
  if (has(user, "orders.viewOwn")) return "own";
  return "none";
}

/** Edit is clamped to the effective view scope so a stale/misconfigured role
 * can never grant mutation access to an order it cannot read. */
export function orderEditScope(
  user: Pick<OrderAccessUser, "isOwner" | "role">,
): OrderAccessScope {
  const view = orderViewScope(user);
  if (view === "none") return "none";
  if (user.isOwner || has(user, "orders.edit")) return view;
  if (has(user, "orders.editOwn")) return "own";
  return "none";
}

/**
 * Захиалгын хамаарал: толгойн мастер, эсвэл ("item" горимд) аль нэг ажлын
 * мөрийн засварчин. `items` ачаалаагүй бол зөвхөн толгойг шалгана.
 */
export type OrderAssignmentRef = {
  assignedToId: string | null;
  items?: ReadonlyArray<{ assignedToId?: string | null }> | null;
};

export function isOrderAssignedTo(order: OrderAssignmentRef, userId: string): boolean {
  if (order.assignedToId === userId) return true;
  return Boolean(order.items?.some((it) => it.assignedToId === userId));
}

export function canViewOrder(
  user: OrderAccessUser,
  order: OrderAssignmentRef,
): boolean {
  const scope = orderViewScope(user);
  return scope === "branch" || (scope === "own" && isOrderAssignedTo(order, user.id));
}

export function canEditOrder(
  user: OrderAccessUser,
  order: { assignedToId: string | null },
): boolean {
  const scope = orderEditScope(user);
  return scope === "branch" || (scope === "own" && order.assignedToId === user.id);
}

export function canAssignOrders(user: OrderAccessUser): boolean {
  return has(user, "orders.assign");
}

/** "Өөрийн" хүрээ: толгойн мастер ЭСВЭЛ аль нэг ажлын мөрийн засварчин. */
export function ownOrderWhere(userId: string): {
  OR: [{ assignedToId: string }, { items: { some: { assignedToId: string } } }];
} {
  return { OR: [{ assignedToId: userId }, { items: { some: { assignedToId: userId } } }] };
}

export function orderReadWhere(user: OrderAccessUser):
  | Record<string, never>
  | ReturnType<typeof ownOrderWhere>
  | { id: { in: string[] } } {
  const scope = orderViewScope(user);
  if (scope === "branch") return {};
  if (scope === "own") return ownOrderWhere(user.id);
  return { id: { in: [] } };
}

/** Item status is a mutation, so it requires the standalone permission plus
 * the same assignment/broad edit boundary as any other order edit. "item"
 * горимд мөрийн засварчин ("own" засах хүрээтэй) зөвхөн ӨӨРИЙН мөрийн явцыг
 * өөрчилнө — `item` дамжуулсан үед л. */
export function canChangeOrderItemStatus(
  user: OrderAccessUser,
  order: { assignedToId: string | null },
  item?: { assignedToId?: string | null } | null,
): boolean {
  if (!has(user, "orders.itemStatus")) return false;
  if (canEditOrder(user, order)) return true;
  return Boolean(item && item.assignedToId === user.id && orderEditScope(user) === "own");
}

/** Repricing an already-added item is a mutation, so it requires the
 * standalone permission plus the same assignment/broad edit boundary as any
 * other order edit. Does NOT gate the initial price set when a new item is
 * added (addOrderItemAction) — that stays under ordinary `orders.edit`. */
export function canChangeOrderItemPrice(
  user: OrderAccessUser,
  order: { assignedToId: string | null },
): boolean {
  return has(user, "orders.itemPrice") && canEditOrder(user, order);
}

/** Viewing cancelled-item history is read-only, so it's clamped to the view
 * scope (not the edit scope) — a user who can only view the order (but not
 * edit it) can still hold this permission and see its cancellation history. */
export function canViewOrderItemHistory(
  user: OrderAccessUser,
  order: OrderAssignmentRef,
): boolean {
  return has(user, "orders.itemHistory") && canViewOrder(user, order);
}
