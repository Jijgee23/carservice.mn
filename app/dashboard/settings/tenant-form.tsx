"use client";

import { useActionState } from "react";
import {
  type TenantActionState,
  updateTenantAction,
} from "@/app/_actions/tenant";
import { Field, FormError } from "@/app/_components/auth-shell";
import { Btn } from "@/app/_components/landing-ops-ui";
import { SwitchField } from "./_components/compact";

type Initial = {
  name: string;
  registerNumber: string;
  email: string;
  phone1: string;
  phone2: string | null;
  acceptsOnlineBooking: boolean;
  requireCashSession: boolean;
};

export function TenantForm({
  initial,
  onlineBookingInPlan = true,
}: {
  initial: Initial;
  // «Онлайн цаг захиалга» модуль багцад ороогүй бол toggle огт харагдахгүй.
  onlineBookingInPlan?: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    TenantActionState,
    FormData
  >(updateTenantAction, null);

  const fe = state?.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      {state?.ok && state.message ? (
        <div className="bg-[var(--oc-ok)]/10 border border-[var(--oc-ok)]/25 rounded-lg px-3 py-2 text-sm text-[var(--oc-ok)]">
          {state.message}
        </div>
      ) : null}
      <FormError
        message={state?.message && !state.ok ? state.message : undefined}
      />

      <div className="grid gap-x-3 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Байгууллага / хувь хүний нэр" htmlFor="name" error={fe.name} className="sm:col-span-2 xl:col-span-1">
          <input
            id="name"
            name="name"
            type="text"
            required
            defaultValue={initial.name}
            className={`auth-input ${fe.name ? "border-red-500/50" : ""}`}
          />
        </Field>
        <Field label="Регистр" htmlFor="registerNumber" hint="7 оронтой тоо эсвэл ҮҮ99993333" error={fe.registerNumber}>
          <input
            id="registerNumber"
            name="registerNumber"
            type="text"
            maxLength={10}
            required
            defaultValue={initial.registerNumber}
            className={`auth-input font-plex-mono ${fe.registerNumber ? "border-red-500/50" : ""}`}
          />
        </Field>
        <Field label="Имэйл" htmlFor="email" hint="Заавал биш" error={fe.email}>
          <input
            id="email"
            name="email"
            type="email"
            defaultValue={initial.email}
            className={`auth-input ${fe.email ? "border-red-500/50" : ""}`}
          />
        </Field>
        <Field label="Утас 1" htmlFor="phone1" error={fe.phone1}>
          <input
            id="phone1"
            name="phone1"
            type="tel"
            inputMode="numeric"
            maxLength={8}
            pattern="[0-9]{8}"
            required
            defaultValue={initial.phone1}
            className={`auth-input font-plex-mono ${fe.phone1 ? "border-red-500/50" : ""}`}
          />
        </Field>
        <Field label="Утас 2" htmlFor="phone2" hint="Заавал биш" error={fe.phone2}>
          <input
            id="phone2"
            name="phone2"
            type="tel"
            inputMode="numeric"
            maxLength={8}
            pattern="[0-9]{8}"
            defaultValue={initial.phone2 ?? ""}
            className="auth-input font-plex-mono"
          />
        </Field>
      </div>

      <div className="grid gap-x-6 border-t border-[var(--oc-line2)] pt-3 md:grid-cols-2">
        {onlineBookingInPlan ? (
          <SwitchField
            name="acceptsOnlineBooking"
            defaultChecked={initial.acceptsOnlineBooking}
            title="Онлайн цаг захиалга"
            description="Каталог (/discover)-т харагдаж, үйлчлүүлэгч онлайнаар цаг захиална."
          />
        ) : null}
        <SwitchField
          name="requireCashSession"
          defaultChecked={initial.requireCashSession}
          title="Касс заавал нээх"
          description="Төлбөр бүртгэх, буцаах, тооцоо хийхийн өмнө кассын ээлж нээнэ. Унтраавал «Ээлжээс гадуур» бүртгэнэ."
        />
      </div>

      <div className="flex justify-end">
        <Btn type="submit" disabled={pending} size="sm" className="h-9 px-4">
          {pending ? "..." : "Хадгалах"}
        </Btn>
      </div>
    </form>
  );
}
