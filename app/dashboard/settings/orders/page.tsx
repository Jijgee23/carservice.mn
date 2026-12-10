import { requireUser } from "@/lib/auth";
import { permissionLabel } from "@/lib/auth/permissions";
import { orderNumberYear } from "@/lib/orders/order-settings";
import { getOrderSettings } from "@/lib/orders/order-settings-server";
import { prisma } from "@/lib/prisma";
import { OrderSettingsForm } from "./order-settings-form";
import { SettingsHeader } from "../_components/compact";

export const metadata = {
  title: "Засварын хуудасны тохиргоо",
};

// Owner-only: app/dashboard/settings/layout.tsx.
export default async function OrderSettingsPage() {
  const user = await requireUser();
  const settings = await getOrderSettings(prisma, user.tenantId);

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      <SettingsHeader
        title="Засварын хуудасны тохиргоо"
        description="Дугаарлалт, нээх/хаах дүрэм, хүлээн авалтын шалгах жагсаалт, хэвлэх загвар."
      />
      <OrderSettingsForm
        initial={settings}
        year={orderNumberYear()}
        canCloseUnpaidLabel={permissionLabel("orders.closeUnpaidPostpaid")}
      />
    </div>
  );
}
