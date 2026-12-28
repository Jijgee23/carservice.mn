-- Засварын хуудасны жагсаалтын анхдагч эрэмбэ (createdAt DESC) болон нүүр хуудас/тайлангийн
-- хугацааны шүүлт (completedAt) нь индексгүй байсан тул захиалгын тоо өсөх тусам бүтэн scan хийдэг байв.
CREATE INDEX "ServiceOrder_tenantId_createdAt_idx" ON "ServiceOrder"("tenantId", "createdAt");
CREATE INDEX "ServiceOrder_tenantId_completedAt_idx" ON "ServiceOrder"("tenantId", "completedAt");
