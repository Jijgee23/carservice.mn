-- Төлбөрийн арга салбараар: opt-out (default — every tenant method is available in every branch, no backfill).

-- AlterTable
ALTER TABLE "Branch" ADD COLUMN "qpayDisabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "BranchDisabledPaymentAccount" (
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "paymentAccountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BranchDisabledPaymentAccount_pkey" PRIMARY KEY ("branchId","paymentAccountId")
);

-- CreateIndex
CREATE INDEX "BranchDisabledPaymentAccount_tenantId_idx" ON "BranchDisabledPaymentAccount"("tenantId");
CREATE INDEX "BranchDisabledPaymentAccount_paymentAccountId_idx" ON "BranchDisabledPaymentAccount"("paymentAccountId");

-- AddForeignKey
ALTER TABLE "BranchDisabledPaymentAccount" ADD CONSTRAINT "BranchDisabledPaymentAccount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BranchDisabledPaymentAccount" ADD CONSTRAINT "BranchDisabledPaymentAccount_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BranchDisabledPaymentAccount" ADD CONSTRAINT "BranchDisabledPaymentAccount_paymentAccountId_fkey" FOREIGN KEY ("paymentAccountId") REFERENCES "PaymentAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS (same form as 20261012100000_payment_accounts).
ALTER TABLE "BranchDisabledPaymentAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BranchDisabledPaymentAccount" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'BranchDisabledPaymentAccount' AND policyname = 'tenant_isolation') THEN
    CREATE POLICY tenant_isolation ON "BranchDisabledPaymentAccount"
      USING (current_setting('app.bypass_rls', true) = 'on' OR "tenantId" = current_setting('app.tenant_id', true))
      WITH CHECK (current_setting('app.bypass_rls', true) = 'on' OR "tenantId" = current_setting('app.tenant_id', true));
  END IF;
END $$;
