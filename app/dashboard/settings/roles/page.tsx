import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listTenantRoleOverrides } from "@/lib/roles/tenant-overrides";
import { SettingsHeader } from "../_components/compact";

export const metadata = {
  title: "Ролийн эрх",
};

// Owner-only: app/dashboard/settings/layout.tsx.
export default async function RoleOverridesPage() {
  const user = await requireUser();
  const roles = await listTenantRoleOverrides(user.tenantId);

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      <SettingsHeader
        title="Ролийн эрх"
        description="Ролийг сонгоод эрхийг switch-ээр асаана, шууд хадгалагдана. Ажилтан тус бүрийн хязгаарлалт ажилтны хуудаснаас."
      />

      {roles.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] p-6 text-sm text-[var(--oc-muted2)]">
          Системийн админ одоогоор ролийн эрхийг өөрчлөх боломжийг бүх ролиос түгжсэн байна.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {roles.map((r) => {
            const changed = r.add.length + r.remove.length;
            return (
              <li key={r.roleId}>
                <Link
                  href={`/dashboard/settings/roles/${r.roleId}`}
                  className="block h-full rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 py-3 transition-colors hover:border-[var(--oc-line2)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-sm font-semibold text-[var(--oc-ink)]">{r.name}</h2>
                    <span className="font-plex-mono text-[11px] text-[var(--oc-muted3)] shrink-0">
                      {changed > 0 ? `${changed} өөрчилсөн` : "Анхдагч"}
                    </span>
                  </div>
                  {r.description ? <p className="text-xs text-[var(--oc-muted3)] mt-1 line-clamp-2">{r.description}</p> : null}
                  <p className="mt-2 text-xs text-[var(--oc-muted2)]">
                    {r.effectivePermissions.length} эрхтэй · {r.editablePermissions.length} эрх өөрчилж болно
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
