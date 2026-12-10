"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  type OrderActionState,
  createOrderAction,
  updateOrderAction,
} from "@/app/_actions/orders";
import { IntakeSection, NO_INTAKE_RULES, hasIntakeRequirements, type IntakeRules } from "./intake-section";
import type { OrderAssignmentMode } from "@/lib/orders/order-settings";
import { DialogTile, FormDialog } from "./form-dialog";
import {
  getBranchDaySchedulePreview,
  type BranchDaySchedulePreview,
} from "@/app/_actions/schedule-preview";
import { Field, FormError } from "@/app/_components/auth-shell";
import { DatePicker, todayStr } from "@/app/_components/date-picker";
import { Btn, BtnLink } from "@/app/_components/landing-ops-ui";
import { Select } from "@/app/_components/select";
import { SchedulePreviewGrid } from "@/app/_components/schedule-preview-grid";
import { customerDisplay, customerPickerHint } from "@/lib/customers";
import { formatPhone } from "@/lib/phone";
import { isStandardPlate, normalizePlate, plateLabel } from "@/lib/vehicle-plate";
import { registerCustomerFromSearchAction, registerVehicleFromPlateAction } from "@/app/_actions/orders";
import { DurationHmInput } from "@/app/dashboard/services/duration-input";
import { CreateCustomerModal, type CreatedCustomer } from "@/app/dashboard/customers/create-customer-modal";
import {
  BuildingIcon,
  CarIcon,
  ChoiceChip,
  InfoCard,
  AddIconButton,
  NewFieldLabel,
  NewFieldNote,
  PersonIcon,
} from "./order-form-parts";
import styles from "./order-form.module.css";

import {
  INTERNAL_BLOCKED_BY_PAYMENTS_HINT,
  PAYMENT_MODES,
  defaultModeForVehicle,
  flagsFromMode,
  modeAfterVehicleChange,
  modeFromFlags,
  type PaymentMode,
} from "@/lib/orders/payment-mode";

type Initial = {
  id?: string;
  branchId: string;
  customerId: string;
  vehicleId: string;
  assignedToId: string | null;
  scheduledAt: Date | null;
  notes: string | null;
  isPostpaid?: boolean;
  isInternal?: boolean;
};

type Branch = { id: string; name: string; slotMinutes?: number | null };
type Customer = {
  id: string;
  fullName: string;
  phone: string;
  isOrganization?: boolean;
  orgName?: string | null;
  orgRegnum?: string | null;
};
type Vehicle = {
  id: string;
  plate: string;
  vin?: string | null;
  make: string;
  model: string;
  customerId: string | null;
  isPostpaid?: boolean;
  isAccountVehicle?: boolean;
  ownerIsOrganization?: boolean;
};
type Tech = {
  id: string;
  firstName: string;
  lastName: string;
  branchId: string | null;
  assignableBranchIds: string[];
};
export const ORDER_FORM_ID = "order-form";
const ORDER_SUBMIT_ID = `${ORDER_FORM_ID}-submit`;

/**
 * Хуудасны толгой дахь «үүсгэх» товч. Өмнө нь `form=` атрибуттай хамгаалалтгүй
 * submit байсан тул илгээж байх, зураг/гарын үсэг байршиж байх үед дахин
 * илгээгдэж болдог байв (UI/UX аудит Z-03). Одоо доод (хамгаалалттай) submit
 * товч руу click дамжуулж, түүний `disabled` төлвийг дагана. Submit биш тул
 * Enter-ийн implicit submit ч хамгаалалттай доод товчоор явна.
 */
export function OrderFormHeaderSubmit({ children }: { children: ReactNode }) {
  const [disabled, setDisabled] = useState(false);
  useEffect(() => {
    const target = document.getElementById(ORDER_SUBMIT_ID) as HTMLButtonElement | null;
    if (!target) return;
    const sync = () => setDisabled(target.disabled);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(target, { attributes: true, attributeFilter: ["disabled"] });
    return () => observer.disconnect();
  }, []);
  return (
    <Btn
      type="button"
      disabled={disabled}
      onClick={() => (document.getElementById(ORDER_SUBMIT_ID) as HTMLButtonElement | null)?.click()}
    >
      {children}
    </Btn>
  );
}

function toLocalDatetimeInput(d: Date | null): string {
  if (!d) return "";
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// Шинэ хуудасны «Ойролцоо хугацаа» chip-үүд (минут). «Бүтэн өдөр» = 8 цаг.
const DURATION_PRESETS: Array<{ minutes: number; label: string }> = [
  { minutes: 30, label: "30 мин" },
  { minutes: 60, label: "1 цаг" },
  { minutes: 120, label: "2 цаг" },
  { minutes: 480, label: "Бүтэн өдөр" },
];
// Мастерын карт ийм тооноос олон бол хайлттай Select-ээр сонгуулна.

const noopSubscribe = () => () => {};
/** Hydration-д аюулгүй "mount болсон эсэх" — server/hydration дээр false, дараа нь true. */
function useMounted(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function OrderForm({
  initial,
  branches,
  customers: initialCustomers,
  vehicles: initialVehicles,
  technicians,
  bookingCategories = [],
  bookingDurationMinutes = null,
  backHref = "/dashboard/orders",
  appointmentId,
  next,
  defaultAssignedToId,
  assigneeHint,
  hasPaidPayment = false,
  simplified = false,
  requireAssignee = true,
  assignmentMode = "order",
  intakeRules = NO_INTAKE_RULES,
  hideBranches = false,
}: {
  initial?: Initial;
  branches: Branch[];
  customers: Customer[];
  vehicles: Vehicle[];
  technicians: Tech[];
  bookingCategories?: Array<{ id: string; name: string }>;
  bookingDurationMinutes?: number | null;
  backHref?: string;
  // Цаг захиалгаас үүсгэж буй бол — үүсгэсэн захиалгыг буцаан холбоно.
  appointmentId?: string;
  // Амжилттай хадгалсны дараа буцах зам (жишээ нь: хуваарийн хуудас) —
  // ирээгүй бол одоогийн адил үүсгэсэн захиалга руугаа орно.
  next?: string;
  // Шинэ хуудасны анхны мастер (оноох эрхгүй ажилтанд — өөрөө).
  defaultAssignedToId?: string;
  // QA #28: цагийн мастер сонгогдох боломжгүй үед товч тайлбар.
  assigneeHint?: string;
  // Засварт: төлөгдсөн төлбөртэй бол "Дотоод засвар" сонгох боломжгүй.
  hasPaidPayment?: boolean;
  // Энгийн (FREE) багц: шинэ хуудсанд Өдрийн хуваарь, Ойролцоо хугацаа,
  // Хүлээн авах хэсгийг нууна (бүгд заавал биш тул хадгалалтад нөлөөгүй).
  simplified?: boolean;
  /** Tenant-ийн тохиргоо: хариуцагч заавал эсэх (анхдагч: заавал). */
  requireAssignee?: boolean;
  /** Tenant-ийн тохиргоо: засварчин оноох горим ("none" үед мастер сонгогч нуугдана). */
  assignmentMode?: OrderAssignmentMode;
  /** Tenant-ийн тохиргоо: хүлээн авалтын шаардлага + шалгах жагсаалт. */
  intakeRules?: IntakeRules;
  // Энгийн багц (ганц салбар): салбар сонгох талбарыг нууж, hidden input-аар илгээнэ.
  hideBranches?: boolean;
}) {
  const isEdit = Boolean(initial?.id);
  // «Засварчин сонгуулахгүй» горим: мастер сонгогч, шаардлага бүхэлдээ байхгүй.
  const assignmentOff = assignmentMode === "none";
  const action = isEdit
    ? updateOrderAction.bind(null, initial!.id!)
    : createOrderAction;

  const [state, formAction, pending] = useActionState<
    OrderActionState,
    FormData
  >(action, null);

  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);
  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);

  // Салбарыг нуусан үед (ганц салбар) анхдагчаар тэр салбарыг авна.
  const [branchId, setBranchId] = useState(
    initial?.branchId || (hideBranches ? branches[0]?.id ?? "" : ""),
  );
  const [assignedToId, setAssignedToId] = useState(
    initial?.assignedToId ?? defaultAssignedToId ?? "",
  );
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [vehicleId, setVehicleId] = useState(initial?.vehicleId ?? "");
  // "Төлбөрийн нөхцөл": машины тохиргооноос урьдчилан бөглөгдөж, хэрэглэгч өөрчилж болно.
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    initial?.isPostpaid !== undefined || initial?.isInternal !== undefined
      ? modeFromFlags(initial)
      : defaultModeForVehicle(initialVehicles.find((x) => x.id === initial?.vehicleId)),
  );
  const { isPostpaid, isInternal } = flagsFromMode(paymentMode);
  const internalBlocked = isEdit && hasPaidPayment && paymentMode !== "internal";

  // Үйлчлүүлэгчийн хайлтаас «+ утас — бүртгэх» (машины адил).
  const [customerRegistering, setCustomerRegistering] = useState(false);
  const [customerRegisterError, setCustomerRegisterError] = useState<string | null>(null);
  // Машины хайлтаас «+ дугаар бүртгэх» (машин нэмэх товчийн оронд).
  // Эзэмшигчгүй бүртгэсэн машиныг жагсаалтад харуулж, хуудас үүсгэхэд
  // сонгосон үйлчлүүлэгчид холбоно (createOrderAction).
  const [unownedNewIds, setUnownedNewIds] = useState<string[]>([]);
  const [vehicleRegistering, setVehicleRegistering] = useState(false);
  const [vehicleRegisterError, setVehicleRegisterError] = useState<string | null>(null);
  const [vehicleDetails, setVehicleDetails] = useState<{ plate: string; reason: string } | null>(null);
  const [detailMake, setDetailMake] = useState("");
  const [detailModel, setDetailModel] = useState("");

  // D-111: the two-step "давхцаж байна → press again" confirmation is gone.
  // createOrderAction/updateOrderAction no longer emit `confirmNeeded`, so the
  // armed state, the hidden `confirmed` input and the "Тийм, үргэлжлүүлэх"
  // button label that went with it have all been removed. Working-hours
  // violations still come back as an ordinary `scheduledAt` field error.

  // Заавал талбарыг (салбар/үйлчлүүлэгч/машин) илгээхээс өмнө client дээр
  // шалгаж алдааг шууд харуулна. Утга сонгосон талбарын алдааг (серверийнхийг
  // ч) арилгана — шинэ серверийн хариу ирэхэд дахин эхэлнэ.
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [clearedFields, setClearedFields] = useState<ReadonlySet<string>>(() => new Set());
  const [prevState, setPrevState] = useState(state);
  if (state !== prevState) {
    setPrevState(state);
    setClearedFields(new Set());
  }
  const fe: Record<string, string> = { ...(state?.fieldErrors ?? {}) };
  for (const key of clearedFields) delete fe[key];
  Object.assign(fe, clientErrors);

  function clearFieldError(...keys: string[]) {
    setClientErrors((prev) => {
      if (!keys.some((k) => k in prev)) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
    setClearedFields((prev) => new Set([...prev, ...keys]));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    // Portal-оор render хийгдэх бүртгэлийн modal-ын form-ын submit React-ийн модоор
    // энд bubble хийдэг — зөвхөн энэ form-ынхыг шалгана.
    if (e.target !== e.currentTarget) return;
    const missing: Record<string, string> = {};
    if (!branchId) missing.branchId = "Салбар сонгоно уу.";
    if (!customerId) missing.customerId = "Үйлчлүүлэгчээ сонгоно уу.";
    if (!vehicleId) missing.vehicleId = "Машинаа сонгоно уу.";
    if (!assignmentOff && !effectiveAssignedToId && requireAssignee) missing.assignedToId = "Хариуцах мастер сонгоно уу.";
    setClientErrors(missing);
    if (Object.keys(missing).length > 0) e.preventDefault();
  }

  // Шинэ захиалгад "одоо" гэсэн анхны утгыг зөвхөн client дээр mount-ын дараа
  // тавина (server/client hydration-ий хооронд минут шилжвэл текст зөрж,
  // hydration mismatch өгдөг байсан тул render дундаа `new Date()` дуудахгүй).
  const [autoScheduledAt, setAutoScheduledAt] = useState<Date | null>(
    () => initial?.scheduledAt ?? null,
  );
  // Товлосон огноо/цаг + ойролцоо хугацааг (аль аль нь uncontrolled input,
  // native form submit-д хэвээр ашиглагдана) зөвхөн доорх "ghost" урьдчилсан
  // харагдацад зориулж ажиглана — DatePicker/DurationHmInput-ийн жинхэнэ
  // утгыг удирдахгүй, зөвхөн нэмэлт onChange.
  const [scheduledAtLocal, setScheduledAtLocal] = useState(() =>
    toLocalDatetimeInput(initial?.scheduledAt ?? null),
  );
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  // Тэмдэглэл + ойролцоо хугацааг controlled байлгана: React 19 form action
  // илгээсний дараа uncontrolled талбарыг дахин тохируулдаг тул сервер
  // validation алдаа буцахад бичсэн утга алга болдог байсан (QA #16).
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [notesOpen, setNotesOpen] = useState(false);
  // Хүлээн авах зураг staging хийгдэж байх үед илгээхийг түр хориглоно.
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [durationValues, setDurationValues] = useState({ hours: "", minutes: "" });
  // Шинэ хуудасны chip-үүд: DatePicker uncontrolled тул chip дарахад шинэ `key` +
  // `defaultValue`-аар дахин mount хийж ижил hidden `scheduledAt` утгыг тавина.
  const [scheduleSeed, setScheduleSeed] = useState<{ value: string; n: number } | null>(null);
  // «Одоо» chip сонгогдсон эсэх — анхдагчаар (шинэ, цаггүй) mount-ын үед "одоо" тавигддаг.
  const [nowPicked, setNowPicked] = useState(() => !isEdit && !initial?.scheduledAt);
  const [durationCustom, setDurationCustom] = useState(false);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  // Үйлчлүүлэгчийн талбарын ард «+» товчоор нээгдэх бүртгэлийн modal (шинэ хуудас).
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const mounted = useMounted();
  useEffect(() => {
    if (!isEdit && !initial?.scheduledAt) {
      const now = new Date();
      setAutoScheduledAt(now);
      setScheduledAtLocal(toLocalDatetimeInput(now));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scheduledDateKey = scheduledAtLocal.slice(0, 10);
  const [preview, setPreview] = useState<BranchDaySchedulePreview | null>(null);
  const previewReqIdRef = useRef(0);
  useEffect(() => {
    // Салбар/огноо хоосон бол зүгээр татахгүй — доорх render-ийн нөхцөл
    // (`branchId && scheduledDateKey && preview`) аль хэдийн preview-г
    // харуулахгүй тул энд `setPreview(null)` дуудаж дахин render үүсгэх
    // шаардлагагүй.
    //
    // Засах горимд (захиалгын дэлгэрэнгүй хуудсан дахь маягт) хуваарийн
    // урьдчилсан харагдац огт харагдахгүй тул үүнийг татахгүй — эс бөгөөс
    // салбар/огноо өөрчлөх бүрд ашиггүй сервер дуудлага явна.
    // Энгийн багцад хуваарь харуулахгүй тул мөн татахгүй.
    if (isEdit || simplified || !branchId || !scheduledDateKey) return;
    const id = ++previewReqIdRef.current;
    // Захиалгыг цаг захиалгаас үүсгэж байгаа бол тухайн цаг захиалгын мөрийг
    // өөрөөсөө хасна — эс бөгөөс энэ захиалгын цаг яг тэр цаг захиалгаас
    // урьдчилан бөглөгдсэн тул "ghost" блок үргэлж өөрийнхөө эх сурвалжтай
    // давхцаж, худал давхцлын анхааруулга гарна.
    getBranchDaySchedulePreview(branchId, scheduledDateKey, appointmentId)
      .then((res) => {
        if (id === previewReqIdRef.current) setPreview(res);
      })
      .catch(() => {
        if (id === previewReqIdRef.current) setPreview(null);
      });
  }, [isEdit, simplified, branchId, scheduledDateKey, appointmentId]);

  // Одоо бөглөж буй захиалгын "ghost" блок — сонгосон цаг байхгүй бол алга.
  // Цаг захиалгаас үүссэн бол booking-ийн category-уудаар тооцсон immutable
  // хугацааны snapshot-ыг ашиглана. Шууд walk-in захиалгад хугацаа хоосон
  // байвал сервер талын default-той адил 30 минутын ghost харуулна.
  const ghost = useMemo(() => {
    if (!scheduledAtLocal) return null;
    const startMs = new Date(scheduledAtLocal).getTime();
    if (!Number.isFinite(startMs)) return null;
    const minutes =
      durationMinutes && durationMinutes > 0
        ? durationMinutes
        : bookingDurationMinutes && bookingDurationMinutes > 0
          ? bookingDurationMinutes
          : branches.find((branch) => branch.id === branchId)?.slotMinutes ?? 30;
    return { startMs, endMs: startMs + minutes * 60000, label: "Энэ захиалга" };
  }, [scheduledAtLocal, durationMinutes, bookingDurationMinutes, branches, branchId]);

  const customerById = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers],
  );

  // Үйлчлүүлэгч сонгоогүй бол эзэмшигчтэй бүх машиныг харуулна (машинаа түрүүлж
  // сонгож болно — эзэмшигч нь автоматаар бичигдэнэ). Эзэмшигчгүй машинаас
  // зөвхөн энд дөнгөж бүртгэснийг харуулна — хуудас үүсгэхэд сонгосон
  // үйлчлүүлэгчид холбогдоно. Үйлчлүүлэгч сонгосон бол зөвхөн түүний машинууд.
  const filteredVehicles = useMemo(() => {
    const isNewUnowned = (v: Vehicle) => !v.customerId && unownedNewIds.includes(v.id);
    if (!customerId) return vehicles.filter((v) => v.customerId || isNewUnowned(v));
    return vehicles.filter((v) => v.customerId === customerId || isNewUnowned(v));
  }, [vehicles, customerId, unownedNewIds]);

  // Хайлтад зөв хэлбэрийн, жагсаалтад байхгүй дугаар → «+ бүртгэх» мөр.
  function vehicleCreateRow(query: string) {
    const plate = normalizePlate(query);
    if (!isStandardPlate(plate)) return null;
    // Засах үед эзэмшигчгүй машин холбогдохгүй (updateOrderAction) — үйлчлүүлэгч заавал.
    if (isEdit && !customerId) return null;
    if (filteredVehicles.some((v) => normalizePlate(v.plate) === plate)) return null;
    const owner = customerById.get(customerId);
    return {
      label: `+ ${plate} — машин бүртгэх`,
      hint: owner
        ? `Мэдээллийг дугаараар татаж ${customerDisplay(owner).primary}-д бүртгэнэ`
        : "Мэдээллийг дугаараар татаж бүртгэнэ (үйлчлүүлэгчийг дараа нь сонгоно)",
    };
  }

  // Хайлтын текстээс 8 оронтой утас + (заавал биш) нэр: «99112233 Бат» → утас, нэр.
  function parseCustomerQuery(query: string): { phone: string; fullName: string } | null {
    const phone = query.replace(/[\s-]/g, "").match(/(?<!\d)\d{8}(?!\d)/)?.[0];
    if (!phone) return null;
    const fullName = query.replace(/\d[\d\s-]*\d/g, " ").replace(/\s+/g, " ").trim();
    return { phone, fullName };
  }

  // Хайлтад олдоогүй утас → «+ утас — үйлчлүүлэгч бүртгэх» мөр.
  function customerCreateRow(query: string) {
    const parsed = parseCustomerQuery(query);
    if (!parsed) return null;
    if (customers.some((c) => c.phone === parsed.phone)) return null;
    return {
      label: `+ ${parsed.phone}${parsed.fullName ? ` · ${parsed.fullName}` : ""} — үйлчлүүлэгч бүртгэх`,
      hint: parsed.fullName
        ? "Шинэ үйлчлүүлэгчээр бүртгэж сонгоно"
        : "Нэрийг хамт бичиж болно (жишээ: 99112233 Бат)",
    };
  }

  async function registerCustomer(query: string) {
    const parsed = parseCustomerQuery(query);
    if (!parsed) return;
    setCustomerRegistering(true);
    setCustomerRegisterError(null);
    clearFieldError("customerId");
    try {
      const res = await registerCustomerFromSearchAction(parsed);
      if (!res.ok) {
        setCustomerRegisterError(Object.values(res.fieldErrors ?? {})[0] ?? res.message);
        return;
      }
      onCustomerCreated(res.value.customer);
    } catch {
      setCustomerRegisterError("Үйлчлүүлэгч бүртгэхэд алдаа гарлаа.");
    } finally {
      setCustomerRegistering(false);
    }
  }

  function submitVehicleDetails() {
    if (!vehicleDetails || vehicleRegistering) return;
    const make = detailMake.trim();
    const model = detailModel.trim();
    if (!make || !model) return;
    void registerVehicle(vehicleDetails.plate, { make, model });
  }

  function onVehicleDetailsKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    submitVehicleDetails();
  }

  async function registerVehicle(plate: string, details?: { make: string; model: string }) {
    setVehicleRegistering(true);
    setVehicleRegisterError(null);
    clearFieldError("vehicleId");
    try {
      const res = await registerVehicleFromPlateAction({
        plate,
        customerId: customerId || null,
        ...details,
      });
      if (!res.ok) {
        setVehicleRegisterError(Object.values(res.fieldErrors ?? {})[0] ?? res.message);
        return;
      }
      if ("needsDetails" in res.value) {
        setVehicleDetails({ plate, reason: res.value.reason });
        return;
      }
      const v = res.value.vehicle;
      setVehicles((prev) => [v, ...prev.filter((x) => x.id !== v.id)]);
      if (!v.customerId) setUnownedNewIds((prev) => (prev.includes(v.id) ? prev : [...prev, v.id]));
      else if (v.customerId !== customerId) setCustomerId(v.customerId);
      setVehicleId(v.id);
      setPaymentMode((cur) => modeAfterVehicleChange(cur, v));
      setVehicleDetails(null);
      setDetailMake("");
      setDetailModel("");
    } catch {
      setVehicleRegisterError("Машин бүртгэхэд алдаа гарлаа.");
    } finally {
      setVehicleRegistering(false);
    }
  }

  // Хариуцах мастерыг сонгосон салбараар шүүнэ: тухайн салбарын ажилтан +
  // салбар харьяалалгүй (branchId=null, ж: эзэн/удирдлага бүх салбарыг
  // хариуцдаг) хүмүүс + тухайн салбарыг нэмэлтээр ажилладаг гэж тэмдэглэсэн
  // хүмүүс (олон салбарт дамжиж ажилладаг мастер). Салбар сонгоогүй бол
  // бүгдийг харуулна.
  function isTechAssignableAt(tech: Tech, branch: string): boolean {
    return (
      !tech.branchId ||
      tech.branchId === branch ||
      tech.assignableBranchIds.includes(branch)
    );
  }

  const filteredTechnicians = useMemo(() => {
    if (!branchId) return technicians;
    return technicians.filter((t) => isTechAssignableAt(t, branchId));
  }, [technicians, branchId]);

  // Сонгож болох мастер ганцхан бол сонгуулахгүй — шууд түүнд оноогдоно.
  // Засах үед өөр хүнд (ж: идэвхгүй болсон) оноосон бол дарж бичихгүй.
  const soleTechnician =
    filteredTechnicians.length === 1 &&
    (!assignedToId || assignedToId === filteredTechnicians[0].id)
      ? filteredTechnicians[0]
      : null;
  const effectiveAssignedToId = soleTechnician ? soleTechnician.id : assignedToId;

  // Салбар солиход одоо сонгогдсон мастер шинэ салбарт хамаарахгүй бол цэвэрлэнэ.
  function onBranchChange(v: string) {
    setBranchId(v);
    clearFieldError("branchId");
    const tech = technicians.find((t) => t.id === assignedToId);
    if (tech && !isTechAssignableAt(tech, v)) {
      setAssignedToId("");
    }
  }

  // Машин сонгоход эзэмшигчийг нь автоматаар үйлчлүүлэгч болгож тавина.
  function pickVehicle(id: string) {
    setVehicleId(id);
    if (id) setPaymentMode((cur) => modeAfterVehicleChange(cur, vehicles.find((x) => x.id === id)));
  }

  function onVehicleChange(v: string) {
    pickVehicle(v);
    // Цэвэрлэвэл: эзэмшигч ганц машинтай бол сонгох өөр машин байхгүй тул
    // үйлчлүүлэгчийг ч цэвэрлэж бүх машиныг дахин харуулна; олон машинтай
    // бол үйлчлүүлэгч хэвээр — тэр эзэмшигчийн өөр машиныг сонгоно.
    if (!v) {
      if (customerId && vehicles.filter((x) => x.customerId === customerId).length <= 1) {
        setCustomerId("");
      }
      return;
    }
    const veh = vehicles.find((x) => x.id === v);
    if (veh?.customerId && veh.customerId !== customerId) {
      setCustomerId(veh.customerId);
      clearFieldError("vehicleId", "customerId");
    } else {
      clearFieldError("vehicleId");
    }
  }

  // Үйлчлүүлэгч солиход — сонгосон машин нь шинэ эзэмшигчийнх биш бол цэвэрлэнэ.
  // Тухайн үйлчлүүлэгч яг ганц машинтай бол уг машиныг автоматаар сонгоно.
  function onCustomerChange(v: string) {
    setCustomerId(v);
    // Цэвэрлэвэл машиныг ч цэвэрлэж бүх машиныг дахин харуулна.
    if (!v) {
      setVehicleId("");
      return;
    }
    clearFieldError("customerId");
    const veh = vehicles.find((x) => x.id === vehicleId);
    // Эзэмшигчгүй (дөнгөж бүртгэсэн) машин — шинэ үйлчлүүлэгчид холбогдоно.
    if (veh && (veh.customerId === v || !veh.customerId)) return;
    const owned = vehicles.filter((x) => x.customerId === v);
    pickVehicle(owned.length === 1 ? owned[0].id : "");
  }

  // Байгууллага эсэх: машин дээр derived утга, эс бөгөөс эзэмшигч үйлчлүүлэгчийнх.
  function vehicleIsOrg(v: Vehicle): boolean {
    if (v.ownerIsOrganization !== undefined) return v.ownerIsOrganization;
    return v.customerId ? customerById.get(v.customerId)?.isOrganization === true : false;
  }
  const selectedCustomerIsOrg = customerById.get(customerId)?.isOrganization === true;
  // Сонгосон үйлчлүүлэгчийн утсыг талбарын доор бүтэн харуулна (товч дээр зөвхөн нэр).
  const customerHint =
    [selectedCustomerIsOrg ? "Байгууллага" : null, customerById.get(customerId)?.phone]
      .filter(Boolean)
      .join(" · ") || undefined;
  // Засах горим нь засварын хуудасны дэлгэрэнгүйн нарийн (2/3) баганад байрладаг тул
  // цөөн багана + бүтэн өргөнтэй талбар — утас, машины дугаар таслагдахгүй.
  const fieldMw = "w-full";
  const gridClass = isEdit
    ? "grid gap-3.5 grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3"
    : "grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 xl:grid-rows-[auto_auto_1fr]";
  const notesClass = isEdit
    ? "sm:col-span-2 max-w-2xl self-start"
    : "sm:col-span-2 lg:col-span-3 xl:col-span-2 xl:col-start-1 max-w-2xl self-start";
  const selectedVehicle = vehicles.find((v) => v.id === vehicleId);
  const selectedVehicleIsOrg = selectedVehicle ? vehicleIsOrg(selectedVehicle) : false;

  function onCustomerCreated(c: CreatedCustomer) {
    setCustomers((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
    // Машиныг эхэлж сонгосон бол (эзэмшигчгүй/энэ хүнийх) хэвээр үлдэнэ.
    onCustomerChange(c.id);
  }

  const submitDisabled = pending || intakeBusy || vehicleRegistering || customerRegistering;
  const selectedCustomer = customerById.get(customerId);
  const selectedTech = technicians.find((t) => t.id === effectiveAssignedToId);
  const selectedBranch = branches.find((b) => b.id === branchId);

  // ---- Талбарууд (засах ба шинэ горимд хоёуланд нь) ----
  const banners = (
    <>
      {appointmentId && !isEdit ? <input type="hidden" name="appointmentId" value={appointmentId} /> : null}
      {next && !isEdit ? <input type="hidden" name="next" value={next} /> : null}
      {state?.ok ? (
        <div className="bg-[var(--oc-ok)]/10 border border-[var(--oc-ok)]/25 rounded-lg px-3 py-2 text-sm text-[var(--oc-ok)]">
          {state.message ?? "Хадгалагдлаа."}
        </div>
      ) : null}
      <FormError message={state?.message && !state.ok ? state.message : undefined} />
    </>
  );

  // Тухайн өдрийн бодит хуваарь — ЗӨВХӨН шинэ захиалга үүсгэхэд (цагаа сонгож
  // байгаа тул өдрийн ачаалал хэрэгтэй). Засах маягтад харуулахгүй (хэрэглэгчийн шийдвэр).
  const schedulePreview =
    !isEdit && !simplified && branchId && scheduledDateKey && preview ? (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-[var(--oc-ink2)]">Өдрийн хуваарь</span>
        <SchedulePreviewGrid
          rows={preview.rows}
          axisStartMs={preview.axisStartMs}
          axisEndMs={preview.axisEndMs}
          ghost={ghost}
        />
      </div>
    ) : null;

  const bookingCategoriesBox =
    bookingCategories.length > 0 ? (
      <div className="rounded-lg border border-violet-500/25 bg-violet-500/[0.07] px-4 py-3 max-w-3xl">
        <div className="text-xs font-medium text-violet-200 light:text-violet-800">Захиалгаар сонгосон ангилал</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {bookingCategories.map((category) => (
            <span
              key={category.id}
              className="rounded-full border border-violet-400/25 bg-violet-400/10 px-2.5 py-1 text-xs text-violet-100 light:text-violet-800"
            >
              {category.name}
            </span>
          ))}
        </div>
        <p className="mt-2 text-xs text-[var(--oc-muted3)]">
          Энэ нь хэрэглэгчийн хүсэлтийн ангилал. Бодит ажил, сэлбэг, оношилгоог доороос нэмж өөрчилнө үү.
        </p>
      </div>
    ) : null;

  const branchSelect = (
    <Select
      id="branchId"
      name="branchId"
      required
      value={branchId}
      onChange={onBranchChange}
      error={fe.branchId}
      options={branches.map((b) => ({ value: b.id, label: b.name }))}
      disabled={branches.length <= 1}
    />
  );
  const branchHidden = <input type="hidden" name="branchId" value={branchId} />;
  const branchField = hideBranches ? (
    branchHidden
  ) : (
    <Field label="Салбар" required htmlFor="branchId" error={fe.branchId} className={fieldMw}>
      {branchSelect}
    </Field>
  );

  function pickAssignee(v: string) {
    setAssignedToId(v);
    if (v) clearFieldError("assignedToId");
  }
  const assigneeSelect = (
    <Select
      id="assignedToId"
      name="assignedToId"
      required={requireAssignee}
      value={assignedToId}
      onChange={pickAssignee}
      error={fe.assignedToId}
      clearable
      clearLabel="Мастерыг цэвэрлэх"
      searchable
      searchPlaceholder="Нэрээр хайх…"
      options={filteredTechnicians.map((t) => ({
        value: t.id,
        label: `${t.lastName} ${t.firstName}`,
      }))}
    />
  );
  const soleAssigneeHidden = soleTechnician ? (
    <input type="hidden" name="assignedToId" value={soleTechnician.id} />
  ) : null;

  const assigneeField = assignmentOff ? null : soleTechnician ? (
    soleAssigneeHidden
  ) : (
    <Field
      label="Хариуцах мастер"
      tour="new-order-assignee"
      required={requireAssignee}
      htmlFor="assignedToId"
      hint={assigneeHint}
      error={fe.assignedToId}
      className={fieldMw}
    >
      {assigneeSelect}
    </Field>
  );

  const vehicleHint =
    vehicleRegistering
      ? "Машин бүртгэж байна…"
      : selectedVehicle && !selectedVehicle.customerId
        ? "Эзэмшигчгүй — сонгосон үйлчлүүлэгчид холбогдоно"
        : selectedVehicleIsOrg
          ? "Эзэмшигч: байгууллага"
          : !customerId
            ? "Дугаар, марк, эзэмшигчээр хайна. Сонгоход эзэмшигч автоматаар бичигдэнэ"
            : filteredVehicles.length === 0
              ? "Машин бүртгэгдээгүй — дугаараа бичиж бүртгэнэ"
              : undefined;

  // Create болон засах горимд ижил Select (id/name/creatable хэвээр).
  const vehicleSelect = (
    <Select
      id="vehicleId"
      name="vehicleId"
      required
      value={vehicleId}
      onChange={(v) => {
        setVehicleRegisterError(null);
        onVehicleChange(v);
      }}
      error={vehicleRegisterError ?? fe.vehicleId}
      clearable
      clearLabel="Машиныг цэвэрлэх"
      wrapSelected
      searchable
      searchPlaceholder="Дугаар, марк, эзэмшигчээр хайх…"
      // Шинэ хуудсанд улсын дугаарын томруулсан талбар; засах горимд анхдагч.
      placeholder={isEdit ? undefined : "Улсын дугаар"}
      disabled={vehicleRegistering}
      creatable={{
        getLabel: vehicleCreateRow,
        onCreate: (q) => void registerVehicle(normalizePlate(q)),
      }}
      options={filteredVehicles.map((v) => {
        const owner = v.customerId ? customerById.get(v.customerId) : null;
        const base =
          !customerId && owner
            ? `${v.make} ${v.model} · ${customerDisplay(owner).primary}`
            : `${v.make} ${v.model}`;
        const org = vehicleIsOrg(v) ? `${base} · Байгууллага` : base;
        const hint = !v.customerId
          ? `${org} · Эзэмшигчгүй — сонгосон үйлчлүүлэгчид холбогдоно`
          : v.isAccountVehicle
            ? `${org} · Хэрэглэгчийн бүртгэлээс — энэ хуудастай холбоно`
            : v.isPostpaid
              ? `${org} · Дараа төлбөрт`
              : org;
        return {
          value: v.id,
          // Дугааргүй машиныг VIN-ээр нь ялгаж харуулна/хайна.
          label: plateLabel(v.plate, v.vin),
          hint,
        };
      })}
    />
  );

  const vehicleField = (
    <Field
      label="Машин"
      tour="new-order-vehicle"
      required
      htmlFor="vehicleId"
      hint={vehicleHint}
      error={vehicleRegisterError ?? fe.vehicleId}
      className={fieldMw}
    >
      <div className="flex gap-2">
        <div className="flex-1 min-w-0">
          {vehicleSelect}
        </div>
      </div>
    </Field>
  );

  const customerSelect = (
    <Select
      id="customerId"
      name="customerId"
      required
      value={customerId}
      onChange={(v) => {
        setCustomerRegisterError(null);
        onCustomerChange(v);
        // Шинэ хуудас: сонгосны дараа «Солих» картаа буцаан харуулна.
        if (v) setCustomerPickerOpen(false);
      }}
      error={customerRegisterError ?? fe.customerId}
      disabled={customerRegistering}
      creatable={{
        getLabel: customerCreateRow,
        onCreate: (q) => void registerCustomer(q),
      }}
      clearable
      clearLabel="Үйлчлүүлэгчийг цэвэрлэх"
      wrapSelected
      searchable
      searchPlaceholder="Нэр, утас, регистрээр хайх…"
      // Шинэ хуудсанд шошгоны ард тайлбар байхгүй (нэг мөр) — хайх/бүртгэх зааврыг энд.
      placeholder={isEdit ? (customers.length === 0 ? "— Бүртгэгдээгүй —" : "— Сонгох —") : "Нэр, утсаар хайх / бүртгэх"}
      options={customers.map((c) => {
        const d = customerDisplay(c);
        return {
          value: c.id,
          label: d.primary,
          hint: customerPickerHint(c, d.isOrganization ? d.secondary : null),
        };
      })}
    />
  );

  const customerField = (
    <Field
      label="Үйлчлүүлэгч"
      tour="new-order-customer"
      required
      htmlFor="customerId"
      hint={customerRegistering ? "Үйлчлүүлэгч бүртгэж байна…" : customerHint}
      error={customerRegisterError ?? fe.customerId}
      className={fieldMw}
    >
      {customerSelect}
    </Field>
  );

  // Дугаараар мэдээлэл олдоогүй — марк/загвараа оруулаад бүртгэнэ.
  // Enter нь бүх захиалгыг биш, зөвхөн машиныг бүртгэнэ (UI/UX аудит Z-08).
  const vehicleDetailsBox = vehicleDetails ? (
    <div
      role="group"
      aria-labelledby="vehicle-details-title"
      className="sm:col-span-2 flex flex-col gap-2 rounded-lg border border-[var(--oc-line)] bg-[var(--oc-panel2)] p-3 max-w-2xl"
    >
      <p id="vehicle-details-title" className="text-xs text-[var(--oc-muted3)]">
        <span className="font-plex-mono font-semibold text-[var(--oc-ink)]">{vehicleDetails.plate}</span> ·{" "}
        {vehicleDetails.reason}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Марк"
          value={detailMake}
          onChange={(e) => setDetailMake(e.target.value)}
          onKeyDown={onVehicleDetailsKeyDown}
          placeholder="Марк (Toyota)"
          autoFocus
          className="auth-input max-w-[10rem]"
        />
        <input
          aria-label="Загвар"
          value={detailModel}
          onChange={(e) => setDetailModel(e.target.value)}
          onKeyDown={onVehicleDetailsKeyDown}
          placeholder="Загвар (Prius)"
          className="auth-input max-w-[10rem]"
        />
        <Btn
          type="button"
          disabled={vehicleRegistering || !detailMake.trim() || !detailModel.trim()}
          onClick={submitVehicleDetails}
        >
          {vehicleRegistering ? "Бүртгэж байна…" : "Бүртгэх"}
        </Btn>
        <Btn type="button" variant="ghost" onClick={() => setVehicleDetails(null)}>
          Болих
        </Btn>
      </div>
    </div>
  ) : null;

  // Нэг л DatePicker (нэг hidden `scheduledAt`). Шинэ хуудасны chip дарахад
  // `scheduleSeed` шинэчлэгдэж, шинэ key + defaultValue-аар дахин mount болно —
  // илгээгдэх утга нь яг DatePicker-ээс гараар сонгосонтой ижил хэлбэр (YYYY-MM-DDTHH:mm).
  const scheduledPicker = (className?: string) => (
    <DatePicker
      key={scheduleSeed ? `chip-${scheduleSeed.n}` : autoScheduledAt ? "seeded" : "empty"}
      id="scheduledAt"
      name="scheduledAt"
      withTime
      min={todayStr()}
      defaultValue={scheduleSeed ? scheduleSeed.value : toLocalDatetimeInput(autoScheduledAt)}
      onChange={(v) => {
        setScheduledAtLocal(v);
        setNowPicked(false);
      }}
      error={Boolean(fe.scheduledAt)}
      className={className}
    />
  );

  const scheduledField = (
    <Field
      label="Товлосон огноо"
      tour="new-order-schedule"
      htmlFor="scheduledAt"
      hint="заавал биш"
      error={fe.scheduledAt}
      className={fieldMw}
    >
      {scheduledPicker()}
    </Field>
  );

  // Цаг захиалгаас үүссэн бол хугацааны тооцоолол автоматаар удамшина — энд зөвхөн
  // шууд ирсэн (walk-in) захиалгад ойролцоо хугацааг гараар оруулна (immutable анхны тооцоолол).
  const durationInput = (
    <DurationHmInput
      id="durationHours"
      defaultMinutes={null}
      values={durationValues}
      onValuesChange={setDurationValues}
      invalid={Boolean(fe.durationMinutes)}
      onChange={setDurationMinutes}
    />
  );
  const durationField =
    !isEdit && !appointmentId && !simplified ? (
      <Field
        label="Ойролцоо хугацаа"
        htmlFor="durationHours"
        hint="заавал биш"
        error={fe.durationMinutes}
        className={fieldMw}
      >
        {durationInput}
      </Field>
    ) : null;

  const notesInput = (
    <textarea
      id="notes"
      name="notes"
      rows={isEdit ? 2 : 3}
      value={notes}
      onChange={(e) => setNotes(e.target.value)}
      className="auth-input resize-y"
      placeholder={isEdit ? "Гомдол, тусгай хүсэлт..." : "Үйлчлүүлэгчийн хэлсэн зовиур, тусгай хүсэлт…"}
      aria-label={isEdit ? undefined : "Гомдол, хүсэлт"}
    />
  );

  // Энгийн (FREE) горимд ч заавал бөглөх зүйлтэй бол харуулна.
  const showIntake = !isEdit && (!simplified || hasIntakeRequirements(intakeRules) || intakeRules.checklist.length > 0);

  const paymentHidden = (
    <>
      <input type="hidden" name="isPostpaidField" value="1" />
      <input type="hidden" name="isInternalField" value="1" />
      {isPostpaid ? <input type="hidden" name="isPostpaid" value="on" /> : null}
      {isInternal ? <input type="hidden" name="isInternal" value="on" /> : null}
    </>
  );

  const submitButton = (
    <Btn id={ORDER_SUBMIT_ID} type="submit" disabled={submitDisabled}>
      {pending ? (isEdit ? "Хадгалж байна…" : "Үүсгэж байна…") : isEdit ? "Хадгалах" : "Засварын хуудас үүсгэх"}
    </Btn>
  );

  if (isEdit) {
    return (
      <form id={ORDER_FORM_ID} action={formAction} onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {banners}
        {bookingCategoriesBox}
        <div className={gridClass}>
          {branchField}
          {assigneeField}
          {vehicleField}
          {customerField}
          {vehicleDetailsBox}
          {scheduledField}
          <Field label="Тэмдэглэл" htmlFor="notes" hint="заавал биш" error={fe.notes} className={notesClass}>
            {notesInput}
          </Field>
        </div>

        <fieldset className="rounded-[10px] border border-[var(--oc-line)] bg-[var(--oc-panel2)] p-3 max-w-2xl">
          <legend className="px-1 text-xs font-medium text-[var(--oc-ink2)]">Төлбөрийн нөхцөл</legend>
          {paymentHidden}
          <div className="mt-1 flex flex-wrap gap-2">
            {PAYMENT_MODES.map((m) => {
              const checked = paymentMode === m.value;
              const disabled = m.value === "internal" && internalBlocked;
              return (
                <label
                  key={m.value}
                  // has-[:focus-visible] — sr-only radio-ийн гарын focus-ыг chip дээр харуулна (WCAG 2.4.7, аудит Z-19).
                  className={`inline-flex min-h-8 items-center rounded-md border px-2.5 py-1.5 text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--oc-accent-text)] has-[:focus-visible]:ring-offset-1 has-[:focus-visible]:ring-offset-[var(--oc-panel)] ${
                    disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
                  } ${
                    checked
                      ? "border-[var(--oc-accent)] bg-[var(--oc-accent)]/[0.08] text-[var(--oc-accent-text)]"
                      : "border-[var(--oc-line)] text-[var(--oc-muted2)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMode"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => setPaymentMode(m.value)}
                    className="sr-only"
                  />
                  {m.label}
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-[var(--oc-muted3)]">{PAYMENT_MODES.find((m) => m.value === paymentMode)?.hint}</p>
          {internalBlocked ? (
            <p className="mt-1 text-xs text-[var(--oc-muted3)]">{INTERNAL_BLOCKED_BY_PAYMENTS_HINT}</p>
          ) : null}
        </fieldset>

        <div className="flex gap-2 pt-3 border-t border-[var(--oc-line2)]">
          <BtnLink href={backHref} variant="ghost">
            ← Буцах
          </BtnLink>
          {submitButton}
        </div>
      </form>
    );
  }

  // ---- Шинэ засварын хуудас: дугаарласан картууд + баруун талын хураангуй ----
  const scheduledLabel = (() => {
    if (!scheduledAtLocal) return "—";
    const start = new Date(scheduledAtLocal);
    if (!Number.isFinite(start.getTime())) return "—";
    const hm = (d: Date) => d.toTimeString().slice(0, 5);
    const sameDay = scheduledAtLocal.slice(0, 10) === toLocalDatetimeInput(new Date()).slice(0, 10);
    const day = sameDay ? "Өнөөдөр" : scheduledAtLocal.slice(0, 10).replaceAll("-", ".");
    const end = durationMinutes && durationMinutes > 0 ? new Date(start.getTime() + durationMinutes * 60000) : null;
    return `${day} ${hm(start)}${end ? `–${hm(end)}` : ""}`;
  })();

  // ---- Шинэ хуудасны талбарууд (засах горимд ашиглагдахгүй) ----

  // 1. «Улсын дугаар» — томруулсан сонгогч (доторх нь ижил vehicle Select).
  const vehicleError = vehicleRegisterError ?? fe.vehicleId;
  const newVehicleField = (
    <div data-tour="new-order-vehicle" className="flex flex-col gap-1.5">
      <NewFieldLabel htmlFor="vehicleId" label="Улсын дугаар" required aside="Бичихэд л хайна" />
      <div className="flex items-start gap-2">
        <div className={`${styles.plate} min-w-0 flex-1`}>
          <span className={styles.plateIcon}>
            <CarIcon />
          </span>
          {vehicleSelect}
        </div>
        {/* Машиныг зөвхөн дугаараар (HUR/глобал мэдээлэл) бүртгэнэ — «+» нь дугаарын
            хайлтыг нээж, дугаар бичихэд «+ дугаар — машин бүртгэх» мөр гарна. */}
        <AddIconButton
          label="Шинэ машин бүртгэх — дугаараа бичнэ үү"
          onClick={() => {
            const el = document.getElementById("vehicleId");
            if (el && el.getAttribute("aria-expanded") !== "true") el.click();
          }}
          disabled={vehicleRegistering}
        />
      </div>
      <NewFieldNote error={vehicleError} hint={vehicleHint} />
    </div>
  );

  const vehicleSub = selectedVehicle
    ? [
        !selectedVehicle.customerId ? "Эзэмшигчгүй" : selectedVehicleIsOrg ? "Байгууллагын машин" : null,
        selectedVehicle.isAccountVehicle ? "Хэрэглэгчийн бүртгэлээс" : null,
        selectedVehicle.isPostpaid ? "Дараа төлбөрт" : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const vehicleCard = selectedVehicle ? (
    <div className="flex min-w-0 flex-col">
      <InfoCard>
        <span className="shrink-0 rounded-[6px] bg-[var(--oc-ink)] px-1.5 py-0.5 font-plex-mono text-[11.5px] font-semibold tracking-[0.05em] text-[var(--oc-panel)]">
          {plateLabel(selectedVehicle.plate, selectedVehicle.vin)}
        </span>
        <span className="min-w-0 truncate text-[13px]">
          <b className="font-semibold text-[var(--oc-ink)]">
            {`${selectedVehicle.make} ${selectedVehicle.model}`.trim() || "—"}
          </b>
          {vehicleSub ? <span className="text-xs text-[var(--oc-muted3)]"> · {vehicleSub}</span> : null}
        </span>
      </InfoCard>
    </div>
  ) : null;

  // Үйлчлүүлэгч: сонгосон бол карт + «Солих» (Select-ийг нээнэ), эс бөгөөс Select.
  // Карт харагдах үед Select mount-гүй тул `customerId`-г hidden input-аар илгээнэ.
  const customerError = customerRegisterError ?? fe.customerId;
  const customerNote = customerRegistering ? "Үйлчлүүлэгч бүртгэж байна…" : customerHint;
  const showCustomerCard = Boolean(selectedCustomer) && !customerPickerOpen;
  const customerBlock = (() => {
    if (showCustomerCard && selectedCustomer) {
      const d = customerDisplay(selectedCustomer);
      const phone = selectedCustomer.phone ? formatPhone(selectedCustomer.phone) : null;
      const sub = [
        d.isOrganization ? "Байгууллага" : null,
        d.secondary && d.secondary !== phone ? d.secondary : null,
        phone && phone !== d.primary ? phone : null,
        selectedVehicle?.customerId === customerId ? "машины эзэмшигч" : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return (
        <div data-tour="new-order-customer" className="flex min-w-0 flex-col gap-1.5">
          <input type="hidden" name="customerId" value={customerId} />
          <NewFieldLabel label="Үйлчлүүлэгч" required />
          <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
          <InfoCard>
            <span
              aria-hidden="true"
              className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[var(--oc-line)] bg-[var(--oc-panel)] text-[var(--oc-ink)]"
            >
              {d.isOrganization ? <BuildingIcon size={13} /> : <PersonIcon size={13} />}
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px]" title={sub ? `${d.primary} · ${sub}` : d.primary}>
              <b className="font-semibold text-[var(--oc-ink)]">{d.primary}</b>
              {sub ? <span className="text-xs text-[var(--oc-muted3)]"> · {sub}</span> : null}
            </span>
            <button
              type="button"
              aria-label="Үйлчлүүлэгч солих"
              onClick={() => {
                setCustomerPickerOpen(true);
                requestAnimationFrame(() => document.getElementById("customerId")?.focus());
              }}
              className="shrink-0 rounded-md px-1 py-0.5 text-xs font-semibold text-[var(--oc-accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oc-accent-text)]"
            >
              Солих
            </button>
          </InfoCard>
          </div>
          <AddIconButton label="Шинэ үйлчлүүлэгч бүртгэх" onClick={() => setCustomerModalOpen(true)} />
          </div>
          <NewFieldNote error={customerError} />
        </div>
      );
    }
    return (
      <div data-tour="new-order-customer" className="flex min-w-0 flex-col gap-1.5">
        <NewFieldLabel
          htmlFor="customerId"
          label="Үйлчлүүлэгч"
          required
          aside={
            selectedCustomer ? (
              <button
                type="button"
                onClick={() => setCustomerPickerOpen(false)}
                className="font-semibold text-[var(--oc-accent-text)] hover:underline"
              >
                Болих
              </button>
            ) : null
          }
        />
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">{customerSelect}</div>
          <AddIconButton
            label="Шинэ үйлчлүүлэгч бүртгэх"
            onClick={() => setCustomerModalOpen(true)}
            disabled={customerRegistering}
          />
        </div>
        <NewFieldNote error={customerError} hint={customerNote} />
      </div>
    );
  })();

  // 2. Салбар — хөнгөн (толгойд нэр нь харагдана).
  const newBranchField = hideBranches ? (
    branchHidden
  ) : (
    <div className="flex min-w-0 flex-col gap-1.5">
      <NewFieldLabel htmlFor="branchId" label="Салбар" required />
      <div className={styles.quiet}>{branchSelect}</div>
      <NewFieldNote error={fe.branchId} />
    </div>
  );

  // Хариуцах мастер — жижиг, хайлттай dropdown (салбарын мэдээлэл hint-ээр, хайлтад ч орно).
  const techStatus = (t: Tech): string | undefined => {
    if (hideBranches) return undefined;
    if (!t.branchId) return "Бүх салбар";
    if (branchId && t.branchId === branchId) return undefined;
    const home = branches.find((b) => b.id === t.branchId)?.name;
    if (!home) return undefined;
    return branchId ? `${home} салбараас` : home;
  };
  const newAssigneeField = assignmentOff ? null : soleTechnician ? (
    soleAssigneeHidden
  ) : (
    <div data-tour="new-order-assignee" className="flex min-w-0 flex-col gap-1.5">
      <NewFieldLabel htmlFor="assignedToId" label="Хариуцах мастер" required={requireAssignee} />
      <div className={styles.quiet}>
        <Select
          id="assignedToId"
          name="assignedToId"
          required={requireAssignee}
          value={assignedToId}
          onChange={pickAssignee}
          error={fe.assignedToId}
          clearable
          clearLabel="Мастерыг цэвэрлэх"
          searchable
          searchPlaceholder="Нэрээр хайх…"
          placeholder="Мастер сонгох"
          options={filteredTechnicians.map((t) => ({
            value: t.id,
            label: `${t.lastName} ${t.firstName}`,
            hint: techStatus(t),
          }))}
        />
      </div>
      <NewFieldNote error={fe.assignedToId} hint={assigneeHint} />
    </div>
  );

  // Хүлээн авах цаг — chip-үүд нь ижил DatePicker-ийн утгыг (scheduledAt) тавина.
  // "Одоо"-оос хамаарах утга/шошгыг зөвхөн mount-ын дараа тооцно (hydration).
  const nowDate = mounted ? new Date() : null;
  const todayKey = nowDate ? toLocalDatetimeInput(nowDate).slice(0, 10) : "";
  const today14Value = nowDate && nowDate.getHours() < 14 ? `${todayKey}T14:00` : null;
  const tomorrowValue = nowDate
    ? `${toLocalDatetimeInput(new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1)).slice(0, 10)}T09:00`
    : null;
  function pickSchedule(value: string, isNow = false) {
    setScheduleSeed((prev) => ({ value, n: (prev?.n ?? 0) + 1 }));
    setScheduledAtLocal(value);
    setNowPicked(isNow);
  }
  const scheduledValid = Boolean(scheduledAtLocal) && Number.isFinite(new Date(scheduledAtLocal).getTime());
  const newScheduledField = (
    <div data-tour="new-order-schedule" className="flex flex-col gap-1.5">
      <NewFieldLabel htmlFor="scheduledAt" label="Хүлээн авах цаг" aside="заавал биш" />
      <div role="group" aria-label="Цагийн түргэн сонголт" className="flex flex-wrap items-center gap-2">
        <ChoiceChip
          selected={nowPicked && Boolean(scheduledAtLocal)}
          onClick={() => pickSchedule(toLocalDatetimeInput(new Date()), true)}
        >
          Одоо
        </ChoiceChip>
        {today14Value ? (
          <ChoiceChip selected={!nowPicked && scheduledAtLocal === today14Value} onClick={() => pickSchedule(today14Value)}>
            Өнөөдөр 14:00
          </ChoiceChip>
        ) : null}
        <ChoiceChip
          selected={!nowPicked && tomorrowValue !== null && scheduledAtLocal === tomorrowValue}
          onClick={() => {
            if (tomorrowValue) pickSchedule(tomorrowValue);
          }}
        >
          Маргааш 09:00
        </ChoiceChip>
        {scheduledPicker(styles.dateChip)}
      </div>
      <NewFieldNote
        error={fe.scheduledAt}
        mono
        hint={
          scheduledValid
            ? `${scheduledAtLocal.slice(0, 10).replaceAll("-", ".")} · ${scheduledAtLocal.slice(11, 16)}`
            : "Цаг товлоогүй"
        }
      />
    </div>
  );

  // Ойролцоо хугацаа — chip нь DurationHmInput-ийн controlled утгыг (durationHours/
  // durationMinutes) тавина; «Өөр…» нь ижил input-ийг ил гаргана (нуусан үед ч илгээгдэнэ).
  const presetMinutes = durationCustom
    ? null
    : (DURATION_PRESETS.find((p) => p.minutes === durationMinutes)?.minutes ?? null);
  const hasDurationValue = Boolean(durationValues.hours.trim() || durationValues.minutes.trim());
  const showDurationInputs =
    durationCustom || Boolean(fe.durationMinutes) || (hasDurationValue && presetMinutes === null);
  function pickDuration(minutes: number) {
    if (presetMinutes === minutes) {
      setDurationValues({ hours: "", minutes: "" });
      setDurationMinutes(null);
      return;
    }
    setDurationValues({ hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60) });
    setDurationMinutes(minutes);
    setDurationCustom(false);
  }
  const endLabel = (() => {
    if (!scheduledValid || !durationMinutes || durationMinutes <= 0) return null;
    const start = new Date(scheduledAtLocal);
    const end = new Date(start.getTime() + durationMinutes * 60000);
    const endLocal = toLocalDatetimeInput(end);
    const sameDay = endLocal.slice(0, 10) === scheduledAtLocal.slice(0, 10);
    return `Дуусах: ${sameDay ? "" : `${endLocal.slice(0, 10).replaceAll("-", ".")} `}${endLocal.slice(11, 16)}`;
  })();
  const newDurationField = durationField ? (
    <div className="flex flex-col gap-1.5">
      <NewFieldLabel id="duration-label" label="Ойролцоо хугацаа" aside="заавал биш" />
      <div role="group" aria-labelledby="duration-label" className="flex flex-wrap items-center gap-2">
        {DURATION_PRESETS.map((p) => (
          <ChoiceChip key={p.minutes} selected={presetMinutes === p.minutes} onClick={() => pickDuration(p.minutes)}>
            {p.label}
          </ChoiceChip>
        ))}
        <ChoiceChip
          selected={showDurationInputs}
          onClick={() => {
            setDurationCustom(true);
            requestAnimationFrame(() => document.getElementById("durationHours")?.focus());
          }}
        >
          Өөр…
        </ChoiceChip>
      </div>
      <div className={showDurationInputs ? "" : "hidden"}>{durationInput}</div>
      <NewFieldNote error={fe.durationMinutes} mono hint={endLabel} />
    </div>
  ) : null;

  return (
    <form
      id={ORDER_FORM_ID}
      action={formAction}
      onSubmit={onSubmit}
      className="flex flex-wrap items-start gap-4"
      noValidate
    >
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
        {banners}
        {bookingCategoriesBox}

        <section className={NEW_CARD}>
          <SectionHead n={1} title="Машин, үйлчлүүлэгч" />
          <div className="grid items-start gap-x-4 gap-y-3 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              {newVehicleField}
              {vehicleCard}
            </div>
            {customerBlock}
          </div>
          {vehicleDetailsBox}
          <CreateCustomerModal
            open={customerModalOpen}
            onClose={() => setCustomerModalOpen(false)}
            onCreated={(c) => {
              setCustomerModalOpen(false);
              onCustomerCreated(c);
            }}
          />
        </section>

        <section className={NEW_CARD}>
          <SectionHead
            n={2}
            title={assignmentOff ? "Цаг" : "Мастер ба цаг"}
            aside={hideBranches || !selectedBranch ? null : selectedBranch.name}
          />
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {newBranchField}
            {newAssigneeField}
          </div>
          {schedulePreview}
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {newScheduledField}
            {newDurationField}
          </div>
        </section>

        {/* 3. Гомдол, хүлээн авалт — нэг мөр: гарчиг · товч тойм · 2 жижиг товч. */}
        <section className={NEW_CARD}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <SectionHead n={3} title="Гомдол, хүлээн авалт" fill={false} />
            <span className="min-w-[8rem] flex-1 truncate text-xs text-[var(--oc-muted3)]">
              {notes.trim() ? notes.trim() : "Үйлчлүүлэгчийн зовиур, машины байдал"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <DialogTile
                compact
                title="Гомдол, хүсэлт"
                hint={fe.notes ?? (notes.trim() ? notes.trim() : "Үйлчлүүлэгчийн хэлсэн зовиур, тусгай хүсэлт")}
                state={fe.notes ? "error" : notes.trim() ? "filled" : "empty"}
                onClick={() => setNotesOpen(true)}
                icon={
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
                    <path d="M8.5 10.5h7M8.5 13.5h4.5" />
                  </svg>
                }
              />
              {showIntake ? (
                <IntakeSection error={fe.intake} rules={intakeRules} onBusyChange={setIntakeBusy} dialog compactTile />
              ) : null}
            </div>
          </div>
          {fe.notes ? <p className="text-xs text-red-400 light:text-red-600">{fe.notes}</p> : null}
          <FormDialog
            open={notesOpen}
            onClose={() => setNotesOpen(false)}
            title="Гомдол, хүсэлт"
            description="Үйлчлүүлэгчийн хэлсэн зовиур, тусгай хүсэлтийг тэмдэглэнэ."
          >
            <div className="flex flex-col gap-1.5 [&_textarea]:min-h-[160px]">
              {notesInput}
              {fe.notes ? <p className="text-xs text-red-400 light:text-red-600">{fe.notes}</p> : null}
            </div>
          </FormDialog>
        </section>

        {/* 4. Төлбөрийн нөхцөл — нэг мөр: гарчиг · жижиг сегмент · сонгосны тайлбар. */}
        <section data-tour="new-order-payment" className={NEW_CARD}>
          {paymentHidden}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <SectionHead n={4} title="Төлбөрийн нөхцөл" fill={false} />
            <div role="radiogroup" aria-label="Төлбөрийн нөхцөл" className="flex flex-wrap gap-1.5">
              {PAYMENT_MODES.map((m) => {
                const checked = paymentMode === m.value;
                return (
                  <label
                    key={m.value}
                    title={m.hint}
                    className={`inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-[12.5px] font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--oc-accent-text)] has-[:focus-visible]:ring-offset-1 has-[:focus-visible]:ring-offset-[var(--oc-panel)] ${
                      checked
                        ? "border-[var(--oc-ink)] bg-[var(--oc-ink)] text-[var(--oc-panel)]"
                        : "border-[var(--oc-line)] bg-[var(--oc-panel)] text-[var(--oc-ink)] hover:border-[var(--oc-muted4)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={checked}
                      onChange={() => setPaymentMode(m.value)}
                      className="sr-only"
                    />
                    {m.label}
                  </label>
                );
              })}
            </div>
            <span className="min-w-[8rem] flex-1 truncate text-xs text-[var(--oc-muted3)]">
              {PAYMENT_MODES.find((m) => m.value === paymentMode)?.hint}
            </span>
          </div>
        </section>
      </div>

      <aside className="flex min-w-0 max-w-full flex-[1_1_300px] flex-col gap-3 lg:sticky lg:top-4 lg:max-w-[380px]">
        <section className="flex flex-col rounded-xl border border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 py-3">
          <b className="pb-1.5 text-sm font-semibold text-[var(--oc-ink)]">Хураангуй</b>
          <SummaryRow label="Машин" mono value={selectedVehicle ? plateLabel(selectedVehicle.plate, selectedVehicle.vin) : null} />
          <SummaryRow label="Үйлчлүүлэгч" value={selectedCustomer ? customerDisplay(selectedCustomer).primary : null} />
          <SummaryRow
            label="Мастер"
            value={selectedTech ? `${selectedTech.lastName} ${selectedTech.firstName}` : null}
          />
          <SummaryRow label="Цаг" value={scheduledLabel} />
          <SummaryRow label="Төлбөр" value={PAYMENT_MODES.find((m) => m.value === paymentMode)?.label ?? null} />
          {hideBranches ? null : <SummaryRow label="Салбар" value={selectedBranch?.name ?? null} />}
          <div data-tour="new-order-submit" className="mt-3 flex flex-col">
            <button
              id={ORDER_SUBMIT_ID}
              type="submit"
              disabled={submitDisabled}
              className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--oc-accent-fill)] text-sm font-semibold text-[var(--oc-on-accent)] transition-colors hover:bg-[var(--oc-accent-fill-hi)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Үүсгэж байна…" : "Засварын хуудас үүсгэх"}
              {pending ? null : (
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              )}
            </button>
          </div>
          <BtnLink href={backHref} variant="ghost" size="sm" className="mt-2 h-8 justify-center">
            Цуцлах
          </BtnLink>
        </section>
        <div className="flex gap-2 rounded-lg bg-[var(--oc-panel2)] px-3 py-2.5 text-xs leading-[17px] text-[var(--oc-ink2)]">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="mt-px shrink-0">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 8h.01" />
          </svg>
          <span>Ажил, сэлбэг, оношилгоог хуудас үүссэний дараа нээгдэх хуудсанд нэмнэ.</span>
        </div>
      </aside>
    </form>
  );
}

const NEW_CARD = "flex flex-col gap-3 rounded-xl border border-[var(--oc-line)] bg-[var(--oc-panel)] px-4 py-3";

function SectionHead({
  n,
  title,
  aside,
  fill = true,
}: {
  n: number;
  title: string;
  aside?: string | null;
  /** false бол нэг мөрийн хэсэгт гарчиг өргөн эзлэхгүй (ард нь контент зогсоно). */
  fill?: boolean;
}) {
  return (
    <div className={`flex items-center gap-2 ${fill ? "" : "shrink-0"}`}>
      <span
        aria-hidden="true"
        className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--oc-ink)] font-plex-mono text-[11px] font-medium text-[var(--oc-panel)]"
      >
        {n}
      </span>
      <h2 className={`${fill ? "flex-1" : ""} text-sm font-semibold text-[var(--oc-ink)]`}>{title}</h2>
      {aside ? <span className="text-xs text-[var(--oc-muted3)]">{aside}</span> : null}
    </div>
  );
}

function SummaryRow({ label, value, mono = false }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3 border-t border-[var(--oc-line2)] py-2 text-[13px]">
      <span className="text-[var(--oc-muted3)]">{label}</span>
      <b className={`min-w-0 text-right font-medium text-[var(--oc-ink)] ${mono && value ? "font-plex-mono" : ""}`}>
        {value || <span className="font-normal text-[var(--oc-muted3)]">—</span>}
      </b>
    </div>
  );
}
