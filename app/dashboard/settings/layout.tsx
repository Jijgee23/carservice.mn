import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth";

export default async function SettingsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireUser();
  if (!user.isOwner) {
    redirect("/dashboard/profile");
  }

  // `.settings-compact` (globals.css): тохиргооны бүх хуудсанд input/label/товч нягт.
  return <div className="settings-compact contents">{children}</div>;
}
