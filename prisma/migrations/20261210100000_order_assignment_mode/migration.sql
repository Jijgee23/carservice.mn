-- Засварчин оноох горим (tenant бүр): "order" | "item" | "none".
ALTER TABLE "TenantOrderSettings" ADD COLUMN "assignmentMode" TEXT NOT NULL DEFAULT 'order';

-- Ажил (мөр) бүрийн засварчин — "item" горимд л бөглөгдөнө.
ALTER TABLE "ServiceItem" ADD COLUMN "assignedToId" TEXT;
CREATE INDEX "ServiceItem_assignedToId_idx" ON "ServiceItem"("assignedToId");
ALTER TABLE "ServiceItem" ADD CONSTRAINT "ServiceItem_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
