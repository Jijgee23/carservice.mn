-- /system/audit: бүх тенантаар (tenantId шүүлтгүй) createdAt DESC эрэмбэлэх, тоолоход.
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "SystemAuditLog_createdAt_idx" ON "SystemAuditLog"("createdAt");
