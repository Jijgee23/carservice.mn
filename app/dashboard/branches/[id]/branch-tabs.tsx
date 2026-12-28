import Link from "next/link";
import { deleteBranchAndReturnAction, toggleBranchActiveAction } from "@/app/_actions/branches";
import { ConfirmForm } from "@/app/_components/confirm-form";
import { Btn, BtnLink } from "@/app/_components/landing-ops-ui";
import { formatPhone } from "@/lib/phone";
import { PRIMARY_BRANCH_LOCKED_MESSAGE } from "@/lib/branches-commands";

const CARD = "rounded-2xl border border-[var(--oc-line)] bg-[var(--oc-panel)]";

export type BranchStaffRow = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  isActive: boolean;
  isOwner: boolean;
  /** Үндсэн салбар нь энэ эсэх (эс бол нэмэлтээр хариуцагч болох салбар). */
  home: boolean;
  roleName: string | null;
};

/** «Ажилтан» таб — энэ салбарт харьяалагдах болон хариуцагчаар оноогдож болох ажилтнууд. */
export function BranchStaffTab({
  staff,
  canOpen,
  canAdd,
}: {
  staff: BranchStaffRow[];
  canOpen: boolean;
  canAdd: boolean;
}) {
  const active = staff.filter((u) => u.isActive).length;
  return (
    <section className={`${CARD} flex flex-col`}>
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--oc-line2)] px-5 py-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="text-[15px] font-semibold text-[var(--oc-ink)]">Ажилтнууд</h2>
          <span className="text-xs text-[var(--oc-muted3)]">
            {staff.length} ажилтан · {active} идэвхтэй
          </span>
        </div>
        {canOpen ? (
          <BtnLink href="/dashboard/employees/schedule" variant="ghost">
            Ажлын хуваарь
          </BtnLink>
        ) : null}
        {canAdd ? <BtnLink href="/dashboard/employees/new">+ Ажилтан нэмэх</BtnLink> : null}
      </div>
      {staff.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-[var(--oc-muted3)]">Энэ салбарт ажилтан бүртгэгдээгүй байна.</p>
      ) : (
        <ul className="flex flex-col">
          {staff.map((u) => {
            const name = [u.lastName, u.firstName].filter(Boolean).join(" ") || "—";
            const initials = `${u.lastName?.[0] ?? ""}${u.firstName?.[0] ?? ""}`.toUpperCase() || "?";
            const row = (
              <>
                <span
                  aria-hidden="true"
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    u.isActive ? "bg-[var(--oc-ink)] text-[var(--oc-panel)]" : "bg-[var(--oc-panel2)] text-[var(--oc-muted3)]"
                  }`}
                >
                  {initials}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={`truncate text-sm font-medium ${u.isActive ? "text-[var(--oc-ink)]" : "text-[var(--oc-muted3)]"}`}>
                    {name}
                  </span>
                  <span className="truncate text-xs text-[var(--oc-muted3)]">
                    {u.isOwner ? "Эзэмшигч" : (u.roleName ?? "Эрхгүй")}
                    {u.phone ? <span className="font-plex-mono"> · {formatPhone(u.phone)}</span> : null}
                  </span>
                </span>
                <span className="hidden shrink-0 items-center gap-1.5 sm:flex">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] ${
                      u.home
                        ? "border-[var(--oc-line)] text-[var(--oc-ink2)]"
                        : "border-dashed border-[var(--oc-line)] text-[var(--oc-muted3)]"
                    }`}
                  >
                    {u.home ? "Үндсэн" : "Нэмэлт"}
                  </span>
                  {u.isActive ? null : (
                    <span className="rounded-full bg-[var(--oc-panel2)] px-2 py-0.5 text-[11px] text-[var(--oc-muted3)]">Идэвхгүй</span>
                  )}
                </span>
                {canOpen ? (
                  <span aria-hidden="true" className="shrink-0 text-[var(--oc-muted3)]">
                    →
                  </span>
                ) : null}
              </>
            );
            const cls = "flex items-center gap-3 border-t border-[var(--oc-line2)] px-5 py-3 first:border-t-0";
            return (
              <li key={u.id}>
                {canOpen ? (
                  <Link href={`/dashboard/employees/${u.id}`} className={`${cls} transition-colors hover:bg-[var(--oc-panel2)]`}>
                    {row}
                  </Link>
                ) : (
                  <div className={cls}>{row}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="border-t border-[var(--oc-line2)] px-5 py-3 text-xs text-[var(--oc-muted3)]">
        «Нэмэлт» — үндсэн салбар нь өөр боловч энэ салбарын засварт хариуцагчаар оноогдож болно.
      </p>
    </section>
  );
}

/** «Тохиргоо» таб — төлөв, хуваарь, үнэлгээ, устгах. */
export function BranchSettingsTab({
  branch,
  canToggle,
  canRemove,
  reviewsHref,
  paymentMethods,
}: {
  branch: {
    id: string;
    name: string;
    isActive: boolean;
    isPrimary: boolean;
    ratingAvg: string | null;
    ratingCount: number;
  };
  canToggle: boolean;
  canRemove: boolean;
  reviewsHref: string | null;
  /** «Төлбөрийн аргууд» хэсэг (BranchPaymentMethodsSection) — салбарын тохиргооны картын доор. */
  paymentMethods?: React.ReactNode;
}) {
  const primaryLocked = branch.isPrimary && branch.isActive;
  return (
    <div className="flex flex-col gap-4">
      <section className={`${CARD} flex flex-col gap-4 p-5`}>
        <SettingRow
          title="Салбарын төлөв"
          desc={
            branch.isActive
              ? "Идэвхтэй — засварын хуудас, цаг захиалга, сонголтуудад харагдана."
              : "Идэвхгүй — жагсаалт, сонголтоос нуугдсан. Өгөгдөл, түүх хадгалагдана."
          }
        >
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              branch.isActive ? "bg-[var(--oc-ok)]/12 text-[var(--oc-ok)]" : "bg-[var(--oc-panel2)] text-[var(--oc-muted3)]"
            }`}
          >
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${branch.isActive ? "bg-[var(--oc-ok)]" : "bg-[var(--oc-muted3)]"}`} />
            {branch.isActive ? "Идэвхтэй" : "Идэвхгүй"}
          </span>
          {canToggle && !primaryLocked ? (
            <ConfirmForm
              action={toggleBranchActiveAction}
              enabled={branch.isActive}
              title="Салбарыг идэвхгүй болгох"
              confirmLabel="Идэвхгүй болгох"
              message={`"${branch.name}" салбарыг идэвхгүй болгох уу? Жагсаалт, сонголтоос нуугдана; дахин идэвхжүүлж болно.`}
            >
              <input type="hidden" name="id" value={branch.id} />
              <Btn type="submit" variant="ghost">
                {branch.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
              </Btn>
            </ConfirmForm>
          ) : null}
        </SettingRow>
        {primaryLocked ? <p className="-mt-2 text-xs text-[var(--oc-muted3)]">{PRIMARY_BRANCH_LOCKED_MESSAGE}</p> : null}

        <div className="border-t border-[var(--oc-line2)]" />

        <SettingRow
          title="Нарийвчилсан хуваарь"
          desc="Улирлын цаг, баярын өдөр, онцгой хаалт зэрэг өдөр тус бүрийн өөрчлөлт."
        >
          <BtnLink href={`/dashboard/branches/${branch.id}/schedule`} variant="ghost">
            Нээх →
          </BtnLink>
        </SettingRow>

        <div className="border-t border-[var(--oc-line2)]" />

        <SettingRow title="Үйлчлүүлэгчийн үнэлгээ" desc="carservice.mn дээрх нийтэд харагдах дундаж үнэлгээ.">
          <span className="font-plex-mono text-sm text-[var(--oc-ink)]">
            {branch.ratingCount > 0 && branch.ratingAvg ? (
              <>
                ★ {Number(branch.ratingAvg).toFixed(1)}{" "}
                <span className="text-xs text-[var(--oc-muted3)]">({branch.ratingCount})</span>
              </>
            ) : (
              <span className="font-sans text-xs text-[var(--oc-muted3)]">Үнэлгээгүй</span>
            )}
          </span>
          {reviewsHref ? (
            <Link href={reviewsHref} className="text-[13px] font-medium text-[var(--oc-accent-text)] hover:text-[var(--oc-ink)]">
              Сэтгэгдэл →
            </Link>
          ) : null}
        </SettingRow>
      </section>

      {paymentMethods}

      {canRemove ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-red-500/30 bg-red-500/[0.04] p-5">
          <SettingRow
            title="Салбарыг устгах"
            desc={
              branch.isPrimary
                ? "Үндсэн салбарыг устгах боломжгүй. Эхлээд өөр салбарыг үндсэн болгоно уу."
                : "Бүрмөсөн устгана. Засварын хуудас, касс зэрэг холбоотой бүртгэлтэй бол устгагдахгүй — оронд нь идэвхгүй болгоно уу."
            }
          >
            {branch.isPrimary ? null : (
              <ConfirmForm
                action={deleteBranchAndReturnAction}
                title="Салбар устгах"
                confirmLabel="Устгах"
                message={`"${branch.name}" салбарыг устгах уу? Энэ үйлдлийг буцаах боломжгүй.`}
              >
                <input type="hidden" name="id" value={branch.id} />
                <Btn type="submit" variant="danger">
                  Устгах
                </Btn>
              </ConfirmForm>
            )}
          </SettingRow>
        </section>
      ) : null}
    </div>
  );
}

function SettingRow({ title, desc, children }: { title: string; desc: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
      <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <b className="text-sm font-semibold text-[var(--oc-ink)]">{title}</b>
        <span className="text-xs leading-[17px] text-[var(--oc-muted3)]">{desc}</span>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2.5">{children}</div>
    </div>
  );
}
