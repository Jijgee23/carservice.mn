-- Нэвтрэлтийн төхөөрөмжийн дэлгэрэнгүй: марк (brand) ба OS хувилбар тусдаа талбараар.
--  - RefreshToken (ажилтны мобайл апп): deviceBrand, deviceOsVersion нэмэгдэнэ (хуучин мөр null).
--  - AccountLogin (хэрэглэгчийн апп): нэвтрэлт бүрийн түүх — төрөл, марк, model, OS, OS хувилбар, IP.
--    Хэрэглэгчийн апп refresh token ашиглахгүй (legacy) ч бүртгэгдэнэ. Account глобал тул RLS-гүй.

-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN "deviceBrand" TEXT;
ALTER TABLE "RefreshToken" ADD COLUMN "deviceOsVersion" TEXT;

-- CreateEnum
CREATE TYPE "AccountLoginMethod" AS ENUM ('OTP', 'PASSWORD');

-- CreateTable
CREATE TABLE "AccountLogin" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "method" "AccountLoginMethod" NOT NULL,
    "deviceType" "DevicePlatform",
    "deviceBrand" TEXT,
    "deviceModel" TEXT,
    "deviceOs" TEXT,
    "deviceOsVersion" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountLogin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountLogin_accountId_createdAt_idx" ON "AccountLogin"("accountId", "createdAt");
CREATE INDEX "AccountLogin_createdAt_idx" ON "AccountLogin"("createdAt");

-- AddForeignKey
ALTER TABLE "AccountLogin" ADD CONSTRAINT "AccountLogin_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
