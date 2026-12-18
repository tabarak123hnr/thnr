import {
  Download,
  Eye,
  FileImage,
  IdCard,
  ImagePlus,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { GuestInvoiceDocument } from "../components/invoice/GuestInvoiceDocument";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { FancySelect, SelectField } from "../components/ui/FancySelect";
import { Modal } from "../components/ui/Modal";
import { Field, Input, PageHeader, TextArea } from "../components/ui/Page";
import { InventoryAssignmentEditor } from "../components/inventory/InventoryAssignmentEditor";
import { useApp } from "../context/app-context";
import { useAuth } from "../context/auth-context";
import { useToast } from "../context/toast-context";
import { calcCheckoutBill, calcRoomBill, clampDiscountPercent, taxOptionsFromStay } from "../lib/billing";
import { buildOverallInvoices } from "../lib/invoiceBuild";
import { uploadImageToCloudinary, uploadImagesToCloudinary } from "../lib/cloudinary";
import {
  isGuestEmailConfigured,
  sendGuestCheckInEmail,
} from "../lib/guestEmail";
import {
  paymentBadge,
  paymentPlanLabel,
  paymentSplitLine,
  paymentStatusLabel,
  resolveAmountPaid,
  resolveBalanceDue,
} from "../lib/paymentDisplay";
import { formatRs } from "../lib/utils";
import {
  downloadInvoicePdf,
  printInvoiceElement,
  printPosInvoice,
} from "../lib/invoiceExport";
import {
  cancelCheckIn,
  checkoutGuest,
  createCheckIn,
  subscribeCheckIns,
  updateCheckIn,
  updateGuestStayInventory,
  type CheckInCompanion,
  type CheckInRecord,
  type PaymentMethod,
  type PaymentTiming,
} from "../services/checkIns";
import {
  subscribeInventory,
} from "../services/inventory";
import type { InventoryItem } from "../types/inventory";
import { subscribeRooms, type HotelRoom } from "../services/rooms";
import { subscribeTaxRates, type TaxRate } from "../services/taxRates";
import { confirmCurrentUserPassword } from "../services/userManagement";

const hotelName =
  (import.meta.env.VITE_HOTEL_NAME as string | undefined) ||
  "Tabarak Hotel & Restaurant";

const PURPOSE_OPTIONS = [
  { value: "leisure", label: "Leisure" },
  { value: "business", label: "Business" },
  { value: "family", label: "Family" },
  { value: "other", label: "Other" },
];

const PAYMENT_OPTIONS: { value: PaymentTiming; label: string; description: string }[] = [
  {
    value: "paid_at_checkin",
    label: "Paid full cash at check-in",
    description: "Entire bill collected now.",
  },
  {
    value: "partial",
    label: "Partial — some now, rest later",
    description: "Guest pays some cash at check-in; balance due on checkout.",
  },
  {
    value: "due_on_checkout",
    label: "Pay full on checkout",
    description: "Nothing collected now; full bill when they leave.",
  },
];

const PAYMENT_METHOD_OPTIONS: { value: PaymentMethod; label: string; description: string }[] =
  [
    { value: "cash", label: "Cash", description: "Physical cash at the counter." },
    { value: "card", label: "Card", description: "Debit or credit card." },
    {
      value: "online",
      label: "Online / bank transfer",
      description: "JazzCash, bank transfer, or other digital payment.",
    },
  ];

function resolveTaxFromSelect(
  taxSelect: string,
  customTaxPercent: string,
  taxRates: TaxRate[],
  taxAppliesToRoom: boolean,
) {
  const selectedTax =
    taxSelect !== "none" && taxSelect !== "custom"
      ? taxRates.find((t) => t.id === taxSelect)
      : null;
  const taxPercent =
    taxSelect === "none"
      ? 0
      : taxSelect === "custom"
        ? Math.max(0, Math.min(100, Number(customTaxPercent) || 0))
        : (selectedTax?.percent ?? 0);
  const taxLabel =
    taxSelect === "custom"
      ? `GST ${taxPercent}%`
      : selectedTax
        ? selectedTax.name
        : "";
  return {
    taxPercent,
    taxLabel,
    taxRateId: selectedTax?.id ?? null,
    taxAppliesToRoom: taxSelect === "none" ? true : taxAppliesToRoom,
    taxAppliesToFood: false,
  };
}

function showBillingFieldsForTiming(timing: PaymentTiming) {
  return (
    timing === "paid_at_checkin" ||
    timing === "partial" ||
    timing === "due_on_checkout"
  );
}

function toLocalInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isoToLocalInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return toLocalInputValue(new Date());
  return toLocalInputValue(d);
}

function defaultCheckOut() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(12, 0, 0, 0);
  return toLocalInputValue(d);
}

function formatDateTime(value: string) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function mapReauthError(err: unknown) {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: string }).code)
      : "";
  if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
    return "Incorrect password. Try again.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Wait a moment and try again.";
  }
  return err instanceof Error ? err.message : "Could not verify password.";
}

type CompanionForm = {
  name: string;
  cnic: string;
  phone: string;
  relation: string;
  photoFile: File | null;
  photoPreview: string | null;
  photoUrl: string | null;
  cnicFrontFile: File | null;
  cnicFrontPreview: string | null;
  cnicFrontImageUrl: string | null;
  cnicBackFile: File | null;
  cnicBackPreview: string | null;
  cnicBackImageUrl: string | null;
};

const emptyCompanion = (): CompanionForm => ({
  name: "",
  cnic: "",
  phone: "",
  relation: "",
  photoFile: null,
  photoPreview: null,
  photoUrl: null,
  cnicFrontFile: null,
  cnicFrontPreview: null,
  cnicFrontImageUrl: null,
  cnicBackFile: null,
  cnicBackPreview: null,
  cnicBackImageUrl: null,
});

function emptyForm() {
  return {
    guestName: "",
    phone: "",
    email: "",
    cnic: "",
    nationality: "Pakistan",
    purpose: "leisure",
    roomId: "",
    adults: "1",
    children: "0",
    checkInAt: toLocalInputValue(new Date()),
    checkOutAt: defaultCheckOut(),
    notes: "",
    checkedInBy: "",
    vehicleColor: "",
    vehicleNumber: "",
    paymentTiming: "due_on_checkout" as PaymentTiming,
    amountPaidAtCheckIn: "",
  };
}

function BillSummary({
  nights,
  nightlyRate,
  discountedNightlyRate,
  discountPercent,
  discountAmount,
  roomChargesBefore,
  roomCharges,
  extraCharges,
  taxLabel,
  taxPercent,
  taxAmount,
  taxAppliesToRoom,
  totalBill,
  rs,
  paymentTiming,
  amountPaidAtCheckIn,
}: {
  nights: number;
  nightlyRate: number;
  discountedNightlyRate: number;
  discountPercent: number;
  discountAmount: number;
  roomChargesBefore: number;
  roomCharges: number;
  extraCharges: number;
  taxLabel?: string;
  taxPercent?: number;
  taxAmount?: number;
  taxAppliesToRoom?: boolean;
  totalBill: number;
  rs: string;
  paymentTiming: PaymentTiming;
  amountPaidAtCheckIn: number;
}) {
  const paid =
    paymentTiming === "paid_at_checkin"
      ? totalBill
      : paymentTiming === "partial"
        ? Math.min(totalBill, Math.max(0, amountPaidAtCheckIn))
        : 0;
  const due = Math.max(0, totalBill - paid);
  const hasDiscount = discountPercent > 0 && discountAmount > 0;
  const hasTax = (taxAmount ?? 0) > 0 && (taxPercent ?? 0) > 0;

  return (
    <div className="rounded-2xl border border-[color-mix(in_oklab,var(--accent)_40%,var(--border))] bg-accent-soft px-4 py-3">
      <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">Room bill</p>
      <p className="mt-1 text-sm text-muted">
        {nights} night{nights === 1 ? "" : "s"} × {formatRs(nightlyRate, rs)}
        {hasDiscount ? ` → ${formatRs(discountedNightlyRate, rs)} / night` : ""}
      </p>
      <div className="mt-2 space-y-0.5 text-sm">
        <p className="flex justify-between gap-3">
          <span className="text-muted">Room subtotal</span>
          <span className="font-semibold">
            {formatRs(roomChargesBefore || roomCharges + discountAmount, rs)}
          </span>
        </p>
        {extraCharges > 0 ? (
          <p className="flex justify-between gap-3">
            <span className="text-muted">Extras / food</span>
            <span className="font-semibold">{formatRs(extraCharges, rs)}</span>
          </p>
        ) : null}
        {hasTax ? (
          <p className="flex justify-between gap-3">
            <span className="text-muted">
              {taxLabel || "GST"} ({taxPercent}%)
              {taxAppliesToRoom ? (
                <span className="block text-xs font-normal opacity-80">Room</span>
              ) : null}
            </span>
            <span className="font-semibold">{formatRs(taxAmount ?? 0, rs)}</span>
          </p>
        ) : null}
        {hasDiscount ? (
          <p className="flex justify-between gap-3">
            <span className="text-muted">Discount ({discountPercent}% after GST)</span>
            <span className="font-semibold">−{formatRs(discountAmount, rs)}</span>
          </p>
        ) : null}
      </div>
      <p className="mt-1 text-xl font-extrabold text-[var(--accent)]">
        {formatRs(totalBill, rs)}
      </p>
      {paymentTiming !== "due_on_checkout" || paid > 0 ? (
        <div className="mt-2 space-y-0.5 border-t border-[color-mix(in_oklab,var(--accent)_25%,transparent)] pt-2 text-sm">
          <p className="flex justify-between gap-3">
            <span className="text-muted">Paid at check-in</span>
            <span className="font-semibold">{formatRs(paid, rs)}</span>
          </p>
          <p className="flex justify-between gap-3">
            <span className="text-muted">Due on checkout</span>
            <span className="font-bold text-app">{formatRs(due, rs)}</span>
          </p>
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted">Full amount due when the guest checks out.</p>
      )}
    </div>
  );
}

function CashStatusCard({
  paymentTiming,
  totalBill,
  amountPaidAtCheckIn,
  rs,
}: {
  paymentTiming: PaymentTiming;
  totalBill: number;
  amountPaidAtCheckIn: number;
  rs: string;
}) {
  const paid =
    paymentTiming === "paid_at_checkin"
      ? totalBill
      : paymentTiming === "partial"
        ? Math.min(totalBill, Math.max(0, amountPaidAtCheckIn))
        : 0;
  const due = Math.max(0, totalBill - paid);

  const status =
    paymentTiming === "paid_at_checkin" || (totalBill > 0 && due <= 0)
      ? {
          label: "Paid full",
          tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
          detail: "Entire bill collected at check-in.",
        }
      : paymentTiming === "partial" || paid > 0
        ? {
            label: "Partial",
            tone: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100",
            detail: `${formatRs(paid, rs)} paid now · ${formatRs(due, rs)} still due.`,
          }
        : {
            label: "Due",
            tone: "border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-100",
            detail: `Full ${formatRs(totalBill, rs)} due on checkout.`,
          };

  return (
    <div className={`rounded-2xl border px-4 py-3 ${status.tone}`}>
      <p className="text-xs font-bold uppercase tracking-wide">Cash status</p>
      <p className="mt-1 text-lg font-extrabold">{status.label}</p>
      <p className="mt-0.5 text-sm opacity-90">{status.detail}</p>
    </div>
  );
}

export function CheckInPage() {
  const { t, language } = useApp();
  const { profile, user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const cnicFrontRef = useRef<HTMLInputElement>(null);
  const cnicBackRef = useRef<HTMLInputElement>(null);
  const guestPhotoRef = useRef<HTMLInputElement>(null);
  const additionalDocsRef = useRef<HTMLInputElement>(null);

  const staffDisplayName =
    profile?.name || user?.displayName || user?.email?.split("@")[0] || "";

  const [rooms, setRooms] = useState<HotelRoom[]>([]);
  const [checkIns, setCheckIns] = useState<CheckInRecord[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryAssignments, setInventoryAssignments] = useState<
    CheckInRecord["inventoryAssignments"]
  >([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [filter, setFilter] = useState<"all" | "checked_in" | "checked_out" | "cancelled">(
    "checked_in",
  );

  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [viewRow, setViewRow] = useState<CheckInRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lockedRoomId, setLockedRoomId] = useState<string | null>(null);
  const [passwordModal, setPasswordModal] = useState(false);
  const [secureAction, setSecureAction] = useState<"edit" | "checkout" | "cancel" | null>(null);
  const [pendingEdit, setPendingEdit] = useState<CheckInRecord | null>(null);
  const [adminPassword, setAdminPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [verifyingPassword, setVerifyingPassword] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);
  const [checkedOutBy, setCheckedOutBy] = useState("");

  const [form, setForm] = useState(emptyForm);
  const [companions, setCompanions] = useState<CompanionForm[]>([]);
  const [cnicFrontFile, setCnicFrontFile] = useState<File | null>(null);
  const [cnicBackFile, setCnicBackFile] = useState<File | null>(null);
  const [guestPhotoFile, setGuestPhotoFile] = useState<File | null>(null);
  const [guestPhotoPreview, setGuestPhotoPreview] = useState<string | null>(null);
  const [existingGuestPhotoUrl, setExistingGuestPhotoUrl] = useState<string | null>(null);
  const [cnicFrontPreview, setCnicFrontPreview] = useState<string | null>(null);
  const [cnicBackPreview, setCnicBackPreview] = useState<string | null>(null);
  const [existingCnicFrontUrl, setExistingCnicFrontUrl] = useState<string | null>(null);
  const [existingCnicBackUrl, setExistingCnicBackUrl] = useState<string | null>(null);
  const [additionalDocFiles, setAdditionalDocFiles] = useState<File[]>([]);
  const [additionalDocPreviews, setAdditionalDocPreviews] = useState<string[]>([]);
  const [existingAdditionalDocUrls, setExistingAdditionalDocUrls] = useState<string[]>([]);
  const [nightlyRate, setNightlyRate] = useState(0);
  const [extraCharges, setExtraCharges] = useState(0);
  const [discountPercent, setDiscountPercent] = useState("");
  /** "none" | "custom" | tax rate id */
  const [taxSelect, setTaxSelect] = useState("none");
  const [customTaxPercent, setCustomTaxPercent] = useState("");
  const [taxAppliesToRoom, setTaxAppliesToRoom] = useState(true);
  const [formPaymentMethod, setFormPaymentMethod] = useState<PaymentMethod | "">("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [autoInvoiceCheckInId, setAutoInvoiceCheckInId] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState<"print" | "pos" | "pdf" | null>(null);
  const invoiceSheetRef = useRef<HTMLDivElement>(null);

  const showBillingAtCheckIn = showBillingFieldsForTiming(form.paymentTiming);
  const collectPaymentNow =
    form.paymentTiming === "paid_at_checkin" || form.paymentTiming === "partial";

  useEffect(() => {
    const unsubRooms = subscribeRooms(setRooms);
    const unsubCheckIns = subscribeCheckIns(setCheckIns);
    const unsubTax = subscribeTaxRates(setTaxRates);
    const unsubInventory = subscribeInventory(setInventoryItems, (error) =>
      toastError("Inventory unavailable", error.message),
    );
    return () => {
      unsubRooms();
      unsubCheckIns();
      unsubTax();
      unsubInventory();
    };
  }, [toastError]);

  const overallInvoices = useMemo(
    () => buildOverallInvoices(checkIns, []),
    [checkIns],
  );
  const openInvoice =
    overallInvoices.find(
      (candidate) => candidate.checkInId === autoInvoiceCheckInId,
    ) ?? null;

  useEffect(() => {
    return () => {
      if (cnicFrontPreview) URL.revokeObjectURL(cnicFrontPreview);
      if (cnicBackPreview) URL.revokeObjectURL(cnicBackPreview);
      if (guestPhotoPreview) URL.revokeObjectURL(guestPhotoPreview);
      for (const url of additionalDocPreviews) URL.revokeObjectURL(url);
    };
  }, [cnicFrontPreview, cnicBackPreview, guestPhotoPreview, additionalDocPreviews]);

  const availableRooms = useMemo(
    () =>
      rooms.filter(
        (r) =>
          r.status === "available" ||
          r.status === "reserved" ||
          (lockedRoomId != null && r.id === lockedRoomId),
      ),
    [rooms, lockedRoomId],
  );

  const filtered = useMemo(() => {
    if (filter === "all") return checkIns.filter((c) => c.status !== "cancelled");
    return checkIns.filter((c) => c.status === filter);
  }, [checkIns, filter]);

  const selectedRoom = rooms.find((r) => r.id === form.roomId) ?? null;

  const liveBill = useMemo(() => {
    const rate = nightlyRate || selectedRoom?.rate || 0;
    const pct = showBillingAtCheckIn ? clampDiscountPercent(discountPercent) : 0;
    const resolved = showBillingAtCheckIn
      ? resolveTaxFromSelect(
          taxSelect,
          customTaxPercent,
          taxRates,
          taxAppliesToRoom,
        )
      : resolveTaxFromSelect("none", "", taxRates, true);
    const taxOpts = {
      taxPercent: resolved.taxPercent,
      taxAppliesToRoom: resolved.taxAppliesToRoom,
      taxAppliesToFood: resolved.taxAppliesToFood,
    };

    const empty = {
      nights: 0,
      nightlyRate: rate,
      discountedNightlyRate: rate,
      discountPercent: pct,
      discountAmount: 0,
      roomChargesBefore: 0,
      roomCharges: 0,
      extraCharges,
      subtotal: extraCharges,
      taxPercent: resolved.taxPercent,
      taxAppliesToRoom: taxOpts.taxAppliesToRoom,
      taxAppliesToFood: taxOpts.taxAppliesToFood,
      taxAmount: 0,
      taxLabel: resolved.taxLabel,
      taxRateId: resolved.taxRateId,
      totalBill: extraCharges,
    };

    if (!form.checkInAt || !form.checkOutAt || !rate) {
      return empty;
    }
    try {
      const bill = calcRoomBill(
        rate,
        new Date(form.checkInAt).toISOString(),
        new Date(form.checkOutAt).toISOString(),
        extraCharges,
        pct,
        taxOpts,
      );
      return {
        ...bill,
        taxLabel: resolved.taxLabel,
        taxRateId: resolved.taxRateId,
      };
    } catch {
      const bill = calcRoomBill(
        rate,
        new Date(),
        new Date(Date.now() + 86_400_000),
        extraCharges,
        pct,
        taxOpts,
      );
      return {
        ...bill,
        taxLabel: resolved.taxLabel,
        taxRateId: resolved.taxRateId,
      };
    }
  }, [
    form.checkInAt,
    form.checkOutAt,
    nightlyRate,
    selectedRoom?.rate,
    extraCharges,
    discountPercent,
    taxSelect,
    customTaxPercent,
    taxAppliesToRoom,
    taxRates,
    showBillingAtCheckIn,
  ]);

  const partySize = Math.max(1, Number(form.adults || 1) + Number(form.children || 0));
  const showCompanions = partySize > 1;
  const formOpen = mode === "create" || mode === "edit";

  function resetMedia() {
    if (cnicFrontPreview) URL.revokeObjectURL(cnicFrontPreview);
    if (cnicBackPreview) URL.revokeObjectURL(cnicBackPreview);
    if (guestPhotoPreview) URL.revokeObjectURL(guestPhotoPreview);
    for (const url of additionalDocPreviews) URL.revokeObjectURL(url);
    setCnicFrontFile(null);
    setCnicBackFile(null);
    setGuestPhotoFile(null);
    setGuestPhotoPreview(null);
    setCnicFrontPreview(null);
    setCnicBackPreview(null);
    setExistingGuestPhotoUrl(null);
    setExistingCnicFrontUrl(null);
    setExistingCnicBackUrl(null);
    setAdditionalDocFiles([]);
    setAdditionalDocPreviews([]);
    setExistingAdditionalDocUrls([]);
  }

  function openCreate() {
    resetMedia();
    setForm({ ...emptyForm(), checkedInBy: staffDisplayName });
    setCompanions([]);
    setNightlyRate(0);
    setExtraCharges(0);
    setDiscountPercent("");
    setTaxSelect("none");
    setCustomTaxPercent("");
    setTaxAppliesToRoom(true);
    setFormPaymentMethod("");
    setInventoryAssignments([]);
    setFormError(null);
    setEditingId(null);
    setLockedRoomId(null);
    setMode("create");
  }

  function openCreateForRoom(roomId: string) {
    const room = rooms.find((r) => r.id === roomId);
    if (!room) {
      openCreate();
      return;
    }
    if (room.status === "maintenance" || room.guest) {
      toastError(
        "Cannot check in",
        room.guest
          ? "This room already has a guest. Check them out first."
          : "Room is under maintenance.",
      );
      return;
    }

    resetMedia();
    const booking = room.booking;
    const checkInAt = booking?.checkIn
      ? isoToLocalInput(booking.checkIn)
      : toLocalInputValue(new Date());
    const checkOutAt = booking?.checkOut
      ? isoToLocalInput(booking.checkOut)
      : defaultCheckOut();

    setForm({
      ...emptyForm(),
      roomId: room.id,
      guestName: booking?.guestName || "",
      phone: booking?.phone || "",
      checkInAt,
      checkOutAt,
      checkedInBy: staffDisplayName,
    });
    setCompanions([]);
    setNightlyRate(room.rate);
    setExtraCharges(0);
    setDiscountPercent("");
    setTaxSelect("none");
    setCustomTaxPercent("");
    setTaxAppliesToRoom(true);
    setInventoryAssignments([]);
    setFormError(null);
    setEditingId(null);
    setLockedRoomId(room.id);
    setMode("create");
  }

  useEffect(() => {
    const state = location.state as { openCreate?: boolean; roomId?: string } | null;
    if (!state?.openCreate || !rooms.length) return;
    if (state.roomId) openCreateForRoom(state.roomId);
    else openCreate();
    navigate(location.pathname, { replace: true, state: null });
    // Intentionally only when arriving with navigation state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms, location.key]);

  function openEdit(row: CheckInRecord) {
    resetMedia();
    setForm({
      guestName: row.guestName,
      phone: row.phone,
      email: row.email || "",
      cnic: row.cnic,
      nationality: row.nationality || "Pakistan",
      purpose: row.purpose || "leisure",
      roomId: row.roomId,
      adults: String(row.adults || 1),
      children: String(row.children || 0),
      checkInAt: isoToLocalInput(row.checkInAt),
      checkOutAt: isoToLocalInput(row.checkOutAt),
      notes: row.notes || "",
      checkedInBy: row.checkedInBy || staffDisplayName,
      vehicleColor: row.vehicleColor || "",
      vehicleNumber: row.vehicleNumber || "",
      paymentTiming: row.paymentTiming || "due_on_checkout",
      amountPaidAtCheckIn:
        row.paymentTiming === "partial" || (row.amountPaid > 0 && row.balanceDue > 0)
          ? String(row.amountPaid || "")
          : row.paymentTiming === "paid_at_checkin"
            ? String(row.totalBill || "")
            : "",
    });
    setCompanions(
      row.companions.map((c) => ({
        name: c.name,
        cnic: c.cnic || "",
        phone: c.phone || "",
        relation: c.relation || "",
        photoFile: null,
        photoPreview: null,
        photoUrl: c.photoUrl || null,
        cnicFrontFile: null,
        cnicFrontPreview: null,
        cnicFrontImageUrl: c.cnicFrontImageUrl || null,
        cnicBackFile: null,
        cnicBackPreview: null,
        cnicBackImageUrl: c.cnicBackImageUrl || null,
      })),
    );
    setInventoryAssignments(row.inventoryAssignments ?? []);
    setNightlyRate(row.nightlyRate || rooms.find((r) => r.id === row.roomId)?.rate || 0);
    setExtraCharges(row.extraCharges || 0);
    setDiscountPercent(row.discountPercent ? String(row.discountPercent) : "");
    if (row.taxRateId && taxRates.some((t) => t.id === row.taxRateId)) {
      setTaxSelect(row.taxRateId);
      setCustomTaxPercent("");
    } else if (row.taxPercent > 0) {
      setTaxSelect("custom");
      setCustomTaxPercent(String(row.taxPercent));
    } else {
      setTaxSelect("none");
      setCustomTaxPercent("");
    }
    setTaxAppliesToRoom(row.taxAppliesToRoom !== false);
    setFormPaymentMethod(row.checkInPaymentMethod ?? "");
    setExistingCnicFrontUrl(row.cnicFrontImageUrl || row.cnicImageUrl);
    setExistingCnicBackUrl(row.cnicBackImageUrl);
    setExistingGuestPhotoUrl(row.guestPhotoUrl);
    setAdditionalDocFiles([]);
    setAdditionalDocPreviews([]);
    setExistingAdditionalDocUrls(row.additionalDocumentUrls ?? []);
    setFormError(null);
    setEditingId(row.id);
    setLockedRoomId(row.roomId);
    setMode("edit");
  }

  function requestEdit(row: CheckInRecord) {
    setPendingEdit(row);
    setSecureAction("edit");
    setAdminPassword("");
    setPasswordError(null);
    setPasswordModal(true);
  }

  function requestCheckout(row: CheckInRecord) {
    if (row.status !== "checked_in") return;
    setViewRow(null);
    setPendingEdit(row);
    setSecureAction("checkout");
    setAdminPassword("");
    setPasswordError(null);
    setCheckedOutBy(staffDisplayName);
    setPasswordModal(true);
  }

  function requestCancel(row: CheckInRecord) {
    if (row.status !== "checked_in") return;
    setViewRow(null);
    setPendingEdit(row);
    setSecureAction("cancel");
    setAdminPassword("");
    setPasswordError(null);
    setPasswordModal(true);
  }

  const checkoutPreview = useMemo(() => {
    if (!pendingEdit || secureAction !== "checkout") return null;
    return calcCheckoutBill(
      pendingEdit.nightlyRate,
      pendingEdit.checkInAt,
      pendingEdit.plannedCheckOutAt || pendingEdit.checkOutAt,
      new Date().toISOString(),
      pendingEdit.extraCharges || 0,
      pendingEdit.discountPercent || 0,
      taxOptionsFromStay(pendingEdit),
    );
  }, [
    pendingEdit,
    secureAction,
  ]);

  function closePasswordModal() {
    if (verifyingPassword || checkingOutId) return;
    setPasswordModal(false);
    setAdminPassword("");
    setPendingEdit(null);
    setSecureAction(null);
    setPasswordError(null);
    setCheckedOutBy("");
  }

  async function submitPasswordGate(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingEdit || !secureAction) return;

    if (secureAction === "checkout") {
      if (!checkedOutBy.trim()) {
        setPasswordError("Enter who is checking the guest out.");
        return;
      }
    }

    setVerifyingPassword(true);
    setPasswordError(null);
    try {
      await confirmCurrentUserPassword(adminPassword);
      const row = pendingEdit;
      const action = secureAction;
      setAdminPassword("");
      setPasswordError(null);

      if (action === "edit") {
        setPasswordModal(false);
        setPendingEdit(null);
        setSecureAction(null);
        openEdit(row);
        return;
      }

      if (action === "cancel") {
        setCheckingOutId(row.id);
        try {
          const result = await cancelCheckIn(row.id);
          setPasswordModal(false);
          setPendingEdit(null);
          setSecureAction(null);
          toastSuccess(
            "Check-in cancelled",
            result.restoredReservation
              ? `${result.guestName} removed · Room ${result.roomNumber} reserved again`
              : `${result.guestName} removed · Room ${result.roomNumber} available`,
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : "Cancel failed.";
          setPasswordError(message);
          toastError("Cancel failed", message);
        } finally {
          setCheckingOutId(null);
        }
        return;
      }

      // checkout — payment already validated above
      const nowIso = new Date().toISOString();
      setCheckingOutId(row.id);
      try {
        const result = await checkoutGuest(row.id, {
          mode: "manual",
          at: nowIso,
          checkedOutBy: checkedOutBy.trim(),
          paymentReceived: true,
        });
        setPasswordModal(false);
        setPendingEdit(null);
        setSecureAction(null);
        setCheckedOutBy("");
        if (result) {
          toastSuccess(
            "Checked out",
            result.early
              ? `${result.guestName} · ${result.nights} night(s) · ${formatRs(result.totalBill, t.common.rs)} (was ${result.plannedNights})`
              : `${result.guestName} · ${result.nights} night(s) · ${formatRs(result.totalBill, t.common.rs)}`,
          );
        } else {
          toastSuccess("Checked out", `${row.guestName} · Room ${row.roomNumber}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Checkout failed.";
        setPasswordError(message);
        toastError("Checkout failed", message);
      } finally {
        setCheckingOutId(null);
      }
    } catch (err) {
      setPasswordError(mapReauthError(err));
    } finally {
      setVerifyingPassword(false);
    }
  }

  function onPickCnic(side: "front" | "back", file: File | null) {
    if (side === "front") {
      if (cnicFrontPreview) URL.revokeObjectURL(cnicFrontPreview);
      setCnicFrontFile(file);
      setCnicFrontPreview(file ? URL.createObjectURL(file) : null);
    } else {
      if (cnicBackPreview) URL.revokeObjectURL(cnicBackPreview);
      setCnicBackFile(file);
      setCnicBackPreview(file ? URL.createObjectURL(file) : null);
    }
  }

  function onPickGuestPhoto(file: File | null) {
    if (guestPhotoPreview) URL.revokeObjectURL(guestPhotoPreview);
    setGuestPhotoFile(file);
    setGuestPhotoPreview(file ? URL.createObjectURL(file) : null);
  }

  function onPickAdditionalDocs(files: FileList | null) {
    if (!files?.length) return;
    const nextFiles: File[] = [];
    const nextPreviews: string[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) continue;
      nextFiles.push(file);
      nextPreviews.push(URL.createObjectURL(file));
    }
    if (!nextFiles.length) return;
    setAdditionalDocFiles((prev) => [...prev, ...nextFiles]);
    setAdditionalDocPreviews((prev) => [...prev, ...nextPreviews]);
  }

  function removeNewAdditionalDoc(index: number) {
    setAdditionalDocPreviews((prev) => {
      const url = prev[index];
      if (url) URL.revokeObjectURL(url);
      return prev.filter((_, i) => i !== index);
    });
    setAdditionalDocFiles((prev) => prev.filter((_, i) => i !== index));
  }

  function removeExistingAdditionalDoc(index: number) {
    setExistingAdditionalDocUrls((prev) => prev.filter((_, i) => i !== index));
  }

  function onPickCompanionImage(
    index: number,
    field: "photo" | "cnicFront" | "cnicBack",
    file: File | null,
  ) {
    setCompanions((prev) =>
      prev.map((companion, currentIndex) => {
        if (currentIndex !== index) return companion;
        const previewKey = `${field}Preview` as "photoPreview" | "cnicFrontPreview" | "cnicBackPreview";
        const fileKey = `${field}File` as "photoFile" | "cnicFrontFile" | "cnicBackFile";
        const urlKey =
          field === "photo" ? "photoUrl" : field === "cnicFront" ? "cnicFrontImageUrl" : "cnicBackImageUrl";
        if (companion[previewKey]) URL.revokeObjectURL(companion[previewKey]);
        return {
          ...companion,
          [fileKey]: file,
          [previewKey]: file ? URL.createObjectURL(file) : null,
          ...(file ? {} : { [urlKey]: null }),
        };
      }),
    );
  }

  function addCompanion() {
    setCompanions((prev) => [...prev, emptyCompanion()]);
  }

  function updateCompanion(index: number, patch: Partial<CompanionForm>) {
    setCompanions((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  function removeCompanion(index: number) {
    setCompanions((prev) => prev.filter((_, i) => i !== index));
  }

  function onRoomChange(roomId: string) {
    setForm((p) => ({ ...p, roomId }));
    const room = rooms.find((r) => r.id === roomId);
    if (room) setNightlyRate(room.rate);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const room =
      rooms.find((r) => r.id === form.roomId) ||
      (lockedRoomId ? rooms.find((r) => r.id === lockedRoomId) : undefined);

    if (!form.guestName.trim()) {
      setFormError("Guest name is required.");
      return;
    }
    if (!form.phone.trim()) {
      setFormError("Phone number is required.");
      return;
    }
    if (!form.email.trim() || !form.email.includes("@")) {
      setFormError("Guest email is required so we can send the check-in confirmation.");
      return;
    }
    if (!form.roomId || !room) {
      setFormError("Select an available room.");
      return;
    }
    if (!form.checkInAt || !form.checkOutAt) {
      setFormError("Check-in and check-out date & time are required.");
      return;
    }
    if (new Date(form.checkOutAt) <= new Date(form.checkInAt)) {
      setFormError("Check-out must be after check-in.");
      return;
    }
    if (!form.checkedInBy.trim()) {
      setFormError("Enter who is checking the guest in.");
      return;
    }
    const invalidAssignment = inventoryAssignments.find(
      (assignment) =>
        !Number.isFinite(assignment.quantity) || assignment.quantity <= 0,
    );
    if (invalidAssignment) {
      setFormError(`Enter a valid quantity for ${invalidAssignment.name}.`);
      return;
    }

    const adults = Math.max(1, Number(form.adults) || 1);
    const children = Math.max(0, Number(form.children) || 0);
    const rate = nightlyRate || room.rate;
    const checkInAt = new Date(form.checkInAt).toISOString();
    const checkOutAt = new Date(form.checkOutAt).toISOString();
    const amountPaidAtCheckIn = Number(form.amountPaidAtCheckIn) || 0;

    if (form.paymentTiming === "partial") {
      if (amountPaidAtCheckIn <= 0) {
        setFormError("Enter how much cash the guest paid at check-in.");
        return;
      }
      if (liveBill.totalBill > 0 && amountPaidAtCheckIn > liveBill.totalBill) {
        setFormError("Amount paid cannot be more than the total bill.");
        return;
      }
    }



    if (collectPaymentNow && showBillingAtCheckIn && !formPaymentMethod) {
      setFormError("Select how the guest paid (cash, card, or online).");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      let cnicFrontUrl: string | null | undefined = existingCnicFrontUrl;
      let cnicBackUrl: string | null | undefined = existingCnicBackUrl;
      let guestPhotoUrl: string | null | undefined = existingGuestPhotoUrl;
      if (guestPhotoFile) {
        guestPhotoUrl = await uploadImageToCloudinary(guestPhotoFile, "tabarak/checkins");
      }
      if (cnicFrontFile) {
        cnicFrontUrl = await uploadImageToCloudinary(cnicFrontFile, "tabarak/checkins");
      }
      if (cnicBackFile) {
        cnicBackUrl = await uploadImageToCloudinary(cnicBackFile, "tabarak/checkins");
      }

      const uploadedAdditionalDocs =
        additionalDocFiles.length > 0
          ? await uploadImagesToCloudinary(additionalDocFiles, "tabarak/checkins/documents")
          : [];
      const additionalDocumentUrls = [
        ...existingAdditionalDocUrls,
        ...uploadedAdditionalDocs,
      ];

      const companionPayload: CheckInCompanion[] =
        adults + children > 1
          ? await Promise.all(
              companions.map(async (c) => {
                const photoUrl = c.photoFile
                  ? await uploadImageToCloudinary(c.photoFile, "tabarak/checkins/family")
                  : c.photoUrl || undefined;
                const cnicFrontImageUrl = c.cnicFrontFile
                  ? await uploadImageToCloudinary(c.cnicFrontFile, "tabarak/checkins/family")
                  : c.cnicFrontImageUrl || undefined;
                const cnicBackImageUrl = c.cnicBackFile
                  ? await uploadImageToCloudinary(c.cnicBackFile, "tabarak/checkins/family")
                  : c.cnicBackImageUrl || undefined;
                return {
                  name: c.name,
                  cnic: c.cnic || undefined,
                  phone: c.phone || undefined,
                  relation: c.relation || undefined,
                  photoUrl,
                  cnicFrontImageUrl,
                  cnicBackImageUrl,
                };
              }),
            )
          : [];

      const paidNow =
        form.paymentTiming === "paid_at_checkin"
          ? liveBill.totalBill
          : form.paymentTiming === "partial"
            ? amountPaidAtCheckIn
            : 0;

      if (mode === "edit" && editingId) {
        await updateCheckIn(editingId, {
          roomId: room.id,
          guestName: form.guestName,
          phone: form.phone,
          email: form.email,
          cnic: form.cnic,
          nationality: form.nationality,
          purpose: form.purpose,
          adults,
          children,
          companions: companionPayload,
          checkInAt,
          checkOutAt,
          notes: form.notes,
          checkedInBy: form.checkedInBy,
          vehicleColor: form.vehicleColor,
          vehicleNumber: form.vehicleNumber,
          nightlyRate: rate,
          extraCharges,
          discountPercent: clampDiscountPercent(discountPercent),
          cnicFrontImageUrl: cnicFrontUrl ?? null,
          cnicBackImageUrl: cnicBackUrl ?? null,
          cnicImageUrl: cnicFrontUrl ?? null,
          guestPhotoUrl: guestPhotoUrl ?? null,
          additionalDocumentUrls,
          paymentTiming: form.paymentTiming,
          amountPaidAtCheckIn: paidNow,
          taxRateId: liveBill.taxRateId,
          taxLabel: liveBill.taxLabel,
          taxPercent: liveBill.taxPercent,
          taxAppliesToRoom: liveBill.taxAppliesToRoom,
          taxAppliesToFood: liveBill.taxAppliesToFood,
          checkInPaymentMethod:
            collectPaymentNow && formPaymentMethod ? formPaymentMethod : null,
        });
        await updateGuestStayInventory(editingId, inventoryAssignments);
        toastSuccess("Check-in updated", `Bill is now ${formatRs(liveBill.totalBill, t.common.rs)}`);
      } else {
        const checkInId = await createCheckIn({
          roomId: room.id,
          roomNumber: room.number,
          guestName: form.guestName,
          phone: form.phone,
          email: form.email,
          cnic: form.cnic,
          nationality: form.nationality,
          purpose: form.purpose,
          adults,
          children,
          companions: companionPayload,
          checkInAt,
          checkOutAt,
          inventoryAssignments,
          cnicImageUrl: cnicFrontUrl ?? null,
          cnicFrontImageUrl: cnicFrontUrl ?? null,
          cnicBackImageUrl: cnicBackUrl ?? null,
          guestPhotoUrl: guestPhotoUrl ?? null,
          additionalDocumentUrls,
          notes: form.notes,
          checkedInBy: form.checkedInBy,
          vehicleColor: form.vehicleColor,
          vehicleNumber: form.vehicleNumber,
          nightlyRate: rate,
          extraCharges,
          discountPercent: clampDiscountPercent(discountPercent),
          paymentTiming: form.paymentTiming,
          amountPaidAtCheckIn: paidNow,
          taxRateId: liveBill.taxRateId,
          taxLabel: liveBill.taxLabel,
          taxPercent: liveBill.taxPercent,
          taxAppliesToRoom: liveBill.taxAppliesToRoom,
          taxAppliesToFood: liveBill.taxAppliesToFood,
          checkInPaymentMethod:
            collectPaymentNow && formPaymentMethod ? formPaymentMethod : null,
        });
        setMode(null);
        setAutoInvoiceCheckInId(checkInId);

        const splitPaid =
          form.paymentTiming === "paid_at_checkin"
            ? liveBill.totalBill
            : form.paymentTiming === "partial"
              ? paidNow
              : 0;
        const splitDue = Math.max(0, liveBill.totalBill - splitPaid);

        try {
          await sendGuestCheckInEmail({
            guestName: form.guestName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            roomNumber: room.number,
            checkInAt,
            checkOutAt,
            nights: liveBill.nights,
            nightlyRate: rate,
            discountedNightlyRate: liveBill.discountedNightlyRate,
            discountPercent: liveBill.discountPercent,
            discountAmount: liveBill.discountAmount,
            totalBill: liveBill.totalBill,
            amountPaid: splitPaid,
            balanceDue: splitDue,
            paymentStatus:
              splitDue <= 0 ? "paid" : splitPaid > 0 ? "partial" : "pending",
            paymentTiming: form.paymentTiming,
            adults,
            children,
            nationality: form.nationality,
            cnic: form.cnic,
            notes: form.notes,
            rs: t.common.rs,
          });
          toastSuccess(
            "Checked in",
            `${form.guestName.trim()} → Room ${room.number} · confirmation emailed`,
          );
        } catch (mailErr) {
          toastSuccess(
            "Checked in",
            `${form.guestName.trim()} → Room ${room.number} · ${formatRs(liveBill.totalBill, t.common.rs)}`,
          );
          toastError(
            "Email not sent",
            mailErr instanceof Error
              ? mailErr.message
              : isGuestEmailConfigured()
                ? "Could not send confirmation email."
                : "Add SMTP_* to .env and run the email server to enable guest emails.",
          );
        }
      }

      setMode(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save check-in.";
      setFormError(message);
      toastError("Check-in failed", message);
    } finally {
      setSaving(false);
    }
  }

  async function printInvoice() {
    if (!invoiceSheetRef.current || !openInvoice) return;
    setInvoiceBusy("print");
    try {
      await printInvoiceElement(invoiceSheetRef.current, openInvoice.number);
    } catch (err) {
      toastError(
        "Print failed",
        err instanceof Error ? err.message : "Could not open the print dialog.",
      );
    } finally {
      setInvoiceBusy(null);
    }
  }

  async function printInvoicePos() {
    if (!openInvoice) return;
    setInvoiceBusy("pos");
    try {
      await printPosInvoice(openInvoice, hotelName, t.common.rs);
    } catch (err) {
      toastError(
        "POS print failed",
        err instanceof Error ? err.message : "Could not open the POS print dialog.",
      );
    } finally {
      setInvoiceBusy(null);
    }
  }

  async function downloadInvoice() {
    if (!invoiceSheetRef.current || !openInvoice) return;
    setInvoiceBusy("pdf");
    try {
      await downloadInvoicePdf(
        invoiceSheetRef.current,
        `${openInvoice.number.replace(/[^\w.-]+/g, "_")}.pdf`,
      );
      toastSuccess("Downloaded", `${openInvoice.number}.pdf`);
    } catch (err) {
      toastError(
        "Download failed",
        err instanceof Error ? err.message : "Could not create PDF.",
      );
    } finally {
      setInvoiceBusy(null);
    }
  }

  const roomOptions =
    (mode === "edit" || mode === "create") && lockedRoomId
      ? rooms
          .filter((r) => r.id === lockedRoomId)
          .map((r) => ({
            value: r.id,
            label: `Room ${r.number} · ${language === "ur" && r.typeUr ? r.typeUr : r.type} · ${formatRs(r.rate, t.common.rs)}/night`,
          }))
      : availableRooms.map((r) => ({
          value: r.id,
          label: `Room ${r.number} · ${language === "ur" && r.typeUr ? r.typeUr : r.type} · ${formatRs(r.rate, t.common.rs)}/night`,
        }));

  return (
    <div>
      <PageHeader
        title={t.pages.checkInTitle}
        subtitle="Register guests, extend stays, and keep room bills in sync."
        actions={
          <>
            <div className="min-w-[9rem] flex-1 sm:w-40 sm:flex-none">
              <FancySelect
                value={filter}
                onChange={(v) => setFilter(v as typeof filter)}
                options={[
                  { value: "checked_in", label: "Checked in" },
                  { value: "checked_out", label: "Checked out" },
                  { value: "cancelled", label: "Cancelled" },
                  { value: "all", label: "All (active)" },
                ]}
              />
            </div>
            <Button
              type="button"
              className="w-full shrink-0 cursor-pointer sm:w-auto"
              icon={<Plus className="h-4 w-4" />}
              onClick={openCreate}
            >
              {t.newCheckIn}
            </Button>
          </>
        }
      />

      {filtered.length === 0 ? (
        <Card className="!p-10 text-center">
          <Users className="mx-auto h-10 w-10 text-[var(--accent)]" />
          <p className="mt-3 font-bold">No check-ins yet</p>
          <p className="mt-1 text-sm text-muted">
            Register a guest and assign them to an available room.
          </p>
          <Button type="button" className="mt-4" onClick={openCreate}>
            {t.newCheckIn}
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filtered.map((row) => (
            <Card key={row.id} className="!p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-lg font-extrabold">{row.guestName}</p>
                    <Badge
                      tone={
                        row.status === "checked_in"
                          ? "gold"
                          : row.status === "cancelled"
                            ? "danger"
                            : "muted"
                      }
                    >
                      {row.status === "checked_in"
                        ? "Checked in"
                        : row.status === "cancelled"
                          ? "Cancelled"
                          : "Checked out"}
                    </Badge>
                    {(() => {
                      const b = paymentBadge(row);
                      return <Badge tone={b.tone}>{b.label}</Badge>;
                    })()}
                    {row.paymentStatus === "partial" ||
                    (resolveAmountPaid(row) > 0 && resolveBalanceDue(row) > 0) ? (
                      <span className="text-xs text-muted">
                        {paymentSplitLine(row, t.common.rs)}
                      </span>
                    ) : null}
                    {row.discountPercent > 0 ? (
                      <Badge tone="gold">{row.discountPercent}% off</Badge>
                    ) : null}
                    {row.cnicFrontImageUrl || row.cnicImageUrl || row.cnicBackImageUrl ? (
                      <Badge tone="info">CNIC on file</Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    Room {row.roomNumber} · {row.phone}
                    {row.cnic ? ` · ${row.cnic}` : ""}
                  </p>
                  <p className="mt-2 text-sm">
                    <span className="text-muted">{t.common.checkIn}: </span>
                    <span className="font-semibold">{formatDateTime(row.checkInAt)}</span>
                    <span className="mx-2 text-muted">→</span>
                    <span className="text-muted">{t.common.checkOut}: </span>
                    <span className="font-semibold">{formatDateTime(row.checkOutAt)}</span>
                  </p>
                  <p className="mt-1 text-sm font-bold text-[var(--accent)]">
                    {row.nights || "—"} night(s) · {formatRs(row.totalBill || 0, t.common.rs)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="cursor-pointer !bg-sky-600 !text-white hover:!bg-sky-500"
                    icon={<Eye className="h-3.5 w-3.5" />}
                    onClick={() => setViewRow(row)}
                  >
                    View
                  </Button>
                  {row.status === "checked_in" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="gold"
                        className="cursor-pointer"
                        icon={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() => requestEdit(row)}
                      >
                        {t.common.edit}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        className="cursor-pointer"
                        icon={<LogOut className="h-3.5 w-3.5" />}
                        disabled={checkingOutId === row.id}
                        onClick={() => requestCheckout(row)}
                      >
                        {checkingOutId === row.id ? "Checking out…" : "Check out"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="cursor-pointer text-red-600"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        disabled={checkingOutId === row.id}
                        onClick={() => requestCancel(row)}
                      >
                        Cancel check-in
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(viewRow)}
        onClose={() => setViewRow(null)}
        title="Check-in details"
        subtitle={viewRow ? `Room ${viewRow.roomNumber}` : undefined}
        wide
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setViewRow(null)}>
              Close
            </Button>
            {viewRow?.status === "checked_in" ? (
              <>
                <Button
                  type="button"
                  variant="gold"
                  onClick={() => {
                    const row = viewRow;
                    setViewRow(null);
                    if (row) requestEdit(row);
                  }}
                >
                  Edit stay
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  icon={<LogOut className="h-4 w-4" />}
                  disabled={checkingOutId === viewRow.id}
                  onClick={() => requestCheckout(viewRow)}
                >
                  {checkingOutId === viewRow.id ? "Checking out…" : "Check out"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="text-red-600"
                  icon={<Trash2 className="h-4 w-4" />}
                  disabled={checkingOutId === viewRow.id}
                  onClick={() => requestCancel(viewRow)}
                >
                  Cancel check-in
                </Button>
              </>
            ) : null}
          </>
        }
      >
        {viewRow ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Detail label={t.common.name} value={viewRow.guestName} />
              <Detail label={t.common.phone} value={viewRow.phone} />
              <Detail label={t.common.email} value={viewRow.email || "—"} />
              <Detail label={t.common.cnic} value={viewRow.cnic || "—"} />
              <Detail label={t.common.nationality} value={viewRow.nationality || "—"} />
              <Detail label={t.common.checkIn} value={formatDateTime(viewRow.checkInAt)} />
              <Detail label={t.common.checkOut} value={formatDateTime(viewRow.checkOutAt)} />
              <Detail label="Guests" value={`${viewRow.adults} adults · ${viewRow.children} children`} />
              <Detail label="Purpose" value={viewRow.purpose} />
              <Detail label="Payment" value={paymentStatusLabel(viewRow.paymentStatus)} />
              <Detail label="Payment plan" value={paymentPlanLabel(viewRow.paymentTiming)} />
              <Detail label="Checked in by" value={viewRow.checkedInBy || "—"} />
              <Detail label="Vehicle color" value={viewRow.vehicleColor || "—"} />
              <Detail label="Vehicle number" value={viewRow.vehicleNumber || "—"} />
              {viewRow.status === "checked_out" ? (
                <Detail label="Checked out by" value={viewRow.checkedOutBy || "—"} />
              ) : null}
              <Detail
                label="Paid so far"
                value={formatRs(resolveAmountPaid(viewRow), t.common.rs)}
              />
              <Detail
                label="Balance due"
                value={formatRs(resolveBalanceDue(viewRow), t.common.rs)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(() => {
                const viewBill = calcRoomBill(
                  viewRow.nightlyRate,
                  viewRow.checkInAt,
                  viewRow.checkOutAt,
                  viewRow.extraCharges || 0,
                  viewRow.discountPercent || 0,
                  taxOptionsFromStay(viewRow),
                );
                return (
                  <>
                    <BillSummary
                      nights={viewRow.nights || viewBill.nights}
                      nightlyRate={viewRow.nightlyRate}
                      discountedNightlyRate={
                        viewRow.discountedNightlyRate || viewBill.discountedNightlyRate
                      }
                      discountPercent={viewRow.discountPercent || 0}
                      discountAmount={viewRow.discountAmount || viewBill.discountAmount}
                      roomChargesBefore={viewBill.roomChargesBefore}
                      roomCharges={viewRow.roomCharges || viewBill.roomCharges}
                      extraCharges={viewRow.extraCharges || 0}
                      taxLabel={
                        viewRow.taxLabel ||
                        (viewBill.taxPercent > 0
                          ? `GST ${viewRow.taxPercent || viewBill.taxPercent}%`
                          : "")
                      }
                      taxPercent={viewRow.taxPercent || viewBill.taxPercent}
                      taxAmount={viewRow.taxAmount || viewBill.taxAmount}
                      taxAppliesToRoom={viewRow.taxAppliesToRoom !== false}
                      totalBill={viewRow.totalBill || viewBill.totalBill}
                      rs={t.common.rs}
                      paymentTiming={viewRow.paymentTiming}
                      amountPaidAtCheckIn={resolveAmountPaid(viewRow)}
                    />
                    <CashStatusCard
                      paymentTiming={viewRow.paymentTiming}
                      totalBill={viewRow.totalBill || viewBill.totalBill}
                      amountPaidAtCheckIn={resolveAmountPaid(viewRow)}
                      rs={t.common.rs}
                    />
                  </>
                );
              })()}
            </div>
            {viewRow.companions.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Companions</p>
                <ul className="space-y-1 text-sm">
                  {viewRow.companions.map((c, i) => (
                    <li key={i} className="rounded-lg bg-app px-3 py-2">
                      {c.name}
                      {c.relation ? ` · ${c.relation}` : ""}
                      {c.cnic ? ` · ${c.cnic}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {viewRow.notes ? (
              <p className="rounded-xl bg-app px-3 py-2 text-sm text-muted">{viewRow.notes}</p>
            ) : null}
            {(viewRow.cnicFrontImageUrl || viewRow.cnicImageUrl || viewRow.cnicBackImageUrl) ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {(viewRow.cnicFrontImageUrl || viewRow.cnicImageUrl) ? (
                  <a
                    href={viewRow.cnicFrontImageUrl || viewRow.cnicImageUrl || ""}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block"
                  >
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">
                      CNIC front
                    </p>
                    <img
                      src={viewRow.cnicFrontImageUrl || viewRow.cnicImageUrl || ""}
                      alt="CNIC front"
                      className="h-36 w-full rounded-xl border border-app object-cover"
                    />
                  </a>
                ) : null}
                {viewRow.cnicBackImageUrl ? (
                  <a
                    href={viewRow.cnicBackImageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block"
                  >
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">
                      CNIC back
                    </p>
                    <img
                      src={viewRow.cnicBackImageUrl}
                      alt="CNIC back"
                      className="h-36 w-full rounded-xl border border-app object-cover"
                    />
                  </a>
                ) : null}
              </div>
            ) : null}
            {viewRow.additionalDocumentUrls?.length ? (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                  Additional documents
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {viewRow.additionalDocumentUrls.map((url, index) => (
                    <a
                      key={`view-doc-${index}`}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block"
                    >
                      <img
                        src={url}
                        alt={`Document ${index + 1}`}
                        className="h-28 w-full rounded-xl border border-app object-cover"
                      />
                    </a>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={passwordModal}
        onClose={closePasswordModal}
        title={
          secureAction === "checkout"
            ? "Confirm check-out"
            : secureAction === "cancel"
              ? "Cancel check-in"
              : "Confirm edit"
        }
        subtitle={
          secureAction === "checkout"
            ? `Enter your login password to check out ${pendingEdit?.guestName ?? "this guest"}.`
            : secureAction === "cancel"
              ? `Undo mistaken check-in for ${pendingEdit?.guestName ?? "this guest"}. Room is freed — no bill or dirty status.`
              : `Enter your login password to edit ${pendingEdit?.guestName ?? "this check-in"}.`
        }
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={verifyingPassword || Boolean(checkingOutId)}
              onClick={closePasswordModal}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              form="checkin-password-gate-form"
              variant={
                secureAction === "checkout" || secureAction === "cancel" ? "danger" : "gold"
              }
              disabled={
                verifyingPassword ||
                Boolean(checkingOutId)
              }
            >
              {verifyingPassword || checkingOutId
                ? secureAction === "checkout"
                  ? "Checking out…"
                  : secureAction === "cancel"
                    ? "Cancelling…"
                    : "Verifying…"
                : secureAction === "checkout"
                  ? "Verify & check out"
                  : secureAction === "cancel"
                    ? "Verify & cancel check-in"
                    : "Verify & edit"}
            </Button>
          </>
        }
      >
        <form id="checkin-password-gate-form" className="space-y-4" onSubmit={submitPasswordGate}>
          {passwordError ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {passwordError}
            </p>
          ) : null}

          {secureAction === "checkout" && pendingEdit && checkoutPreview ? (
            <div className="rounded-xl border border-[color-mix(in_oklab,var(--accent)_40%,var(--border))] bg-accent-soft px-4 py-3 text-sm">
              <p className="font-bold">
                Room {pendingEdit.roomNumber} · {pendingEdit.guestName}
              </p>
              <p className="mt-2 text-sm text-muted">
                This will check the guest out and make the room available for housekeeping.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-app bg-app px-4 py-3 text-sm text-muted">
              For security, we re-check <span className="font-semibold text-app">your</span> password
              before editing a guest stay.
            </div>
          )}

          {secureAction === "checkout" && pendingEdit ? (
            <>
              <Field label="Checked out by">
                <Input
                  required
                  value={checkedOutBy}
                  onChange={(e) => setCheckedOutBy(e.target.value)}
                  placeholder="Staff name"
                />
              </Field>
            </>
          ) : null}

          <Field label="Your password">
            <div className="relative">
              <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                required
                type="password"
                autoComplete="current-password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Enter your account password"
                className="ps-10"
              />
            </div>
          </Field>
        </form>
      </Modal>

      <Modal
        open={formOpen}
        onClose={() => !saving && setMode(null)}
        title={mode === "edit" ? "Edit check-in" : t.newCheckIn}
        subtitle={
          mode === "edit"
            ? "Extend stay or update guest details — the bill updates automatically."
            : "Guest details, stay times, and price by nights."
        }
        wide
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setMode(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" form="check-in-form" disabled={saving}>
              {saving ? "Saving…" : mode === "edit" ? "Save changes" : "Complete check-in"}
            </Button>
          </>
        }
      >
        <form id="check-in-form" className="space-y-5" onSubmit={submit}>
          {formError ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {formError}
            </p>
          ) : null}

          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">Primary guest</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.common.name}>
                <Input
                  required
                  value={form.guestName}
                  onChange={(e) => setForm((p) => ({ ...p, guestName: e.target.value }))}
                  placeholder="Full name"
                />
              </Field>
              <Field label={t.common.phone}>
                <Input
                  required
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="03XX-XXXXXXX"
                />
              </Field>
              <Field label={t.common.email}>
                <Input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="guest@email.com"
                />
              </Field>
              <Field label={t.common.cnic}>
                <Input
                  value={form.cnic}
                  onChange={(e) => setForm((p) => ({ ...p, cnic: e.target.value }))}
                  placeholder="XXXXX-XXXXXXX-X"
                />
              </Field>
              <Field label={t.common.nationality}>
                <Input
                  value={form.nationality}
                  onChange={(e) => setForm((p) => ({ ...p, nationality: e.target.value }))}
                />
              </Field>
              <SelectField label={t.common.room}>
                <FancySelect
                  value={form.roomId}
                  onChange={onRoomChange}
                  disabled={mode === "edit" || Boolean(lockedRoomId && mode === "create")}
                  placeholder={
                    roomOptions.length ? "Select available room" : "No available rooms"
                  }
                  options={roomOptions}
                />
              </SelectField>
              <SelectField label="Purpose of visit">
                <FancySelect
                  value={form.purpose}
                  onChange={(purpose) => setForm((p) => ({ ...p, purpose }))}
                  options={PURPOSE_OPTIONS}
                />
              </SelectField>
              <Field label={t.common.adults}>
                <Input
                  required
                  type="number"
                  min={1}
                  value={form.adults}
                  onChange={(e) => setForm((p) => ({ ...p, adults: e.target.value }))}
                />
              </Field>
              <Field label={t.common.children}>
                <Input
                  type="number"
                  min={0}
                  value={form.children}
                  onChange={(e) => setForm((p) => ({ ...p, children: e.target.value }))}
                />
              </Field>
              <Field label={`${t.common.checkIn} (date & time)`}>
                <Input
                  required
                  type="datetime-local"
                  value={form.checkInAt}
                  onChange={(e) => setForm((p) => ({ ...p, checkInAt: e.target.value }))}
                />
              </Field>
              <Field label={`${t.common.checkOut} (date & time)`}>
                <Input
                  required
                  type="datetime-local"
                  value={form.checkOutAt}
                  onChange={(e) => setForm((p) => ({ ...p, checkOutAt: e.target.value }))}
                />
              </Field>
              <SelectField label="Room payment" className="sm:col-span-2">
                <FancySelect
                  value={form.paymentTiming}
                  onChange={(paymentTiming) => {
                    const timing = paymentTiming as PaymentTiming;
                    setForm((p) => ({
                      ...p,
                      paymentTiming: timing,
                      amountPaidAtCheckIn:
                        timing === "partial" ? p.amountPaidAtCheckIn : "",
                    }));
                    if (timing === "due_on_checkout") {
                      setFormPaymentMethod("");
                    }
                  }}
                  options={PAYMENT_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                    description: o.description,
                  }))}
                />
              </SelectField>
              {form.paymentTiming === "partial" ? (
                <Field label="Cash paid at check-in" className="sm:col-span-2">
                  <Input
                    required
                    type="number"
                    min={1}
                    step="1"
                    value={form.amountPaidAtCheckIn}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, amountPaidAtCheckIn: e.target.value }))
                    }
                    placeholder="e.g. 5000"
                  />
                  <p className="mt-1 text-xs text-muted">
                    Remaining balance will be due when the guest checks out.
                  </p>
                </Field>
              ) : null}
              {showBillingAtCheckIn ? (
                <>
              <Field label="Room discount (%)" className="sm:col-span-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(e.target.value)}
                  placeholder="0"
                />
                <p className="mt-1 text-xs text-muted">
                  Applied after GST on the room side — food extras stay full price.
                </p>
              </Field>
              <SelectField label="Sales tax / GST" className="sm:col-span-2">
                <FancySelect
                  value={taxSelect}
                  onChange={(value) => {
                    setTaxSelect(value);
                    if (value === "none") {
                      setCustomTaxPercent("");
                      setTaxAppliesToRoom(true);
                      return;
                    }
                    if (value === "custom") {
                      setTaxAppliesToRoom(true);
                      return;
                    }
                    setCustomTaxPercent("");
                    setTaxAppliesToRoom(true);
                  }}
                  options={[
                    { value: "none", label: "No tax", description: "Bill without GST." },
                    ...taxRates
                      .filter((t) => t.active)
                      .map((t) => ({
                        value: t.id,
                        label: `${t.name} (${t.percent}%)`,
                        description: `${t.percent}% sales tax`,
                      })),
                    {
                      value: "custom",
                      label: "Custom %",
                      description: "Enter a one-off GST percentage.",
                    },
                  ]}
                />
              </SelectField>
              {taxSelect === "custom" ? (
                <Field label="Custom GST %" className="sm:col-span-2">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={customTaxPercent}
                    onChange={(e) => setCustomTaxPercent(e.target.value)}
                    placeholder="e.g. 18"
                  />
                </Field>
              ) : null}

              {collectPaymentNow ? (
                <SelectField label="Payment method" className="sm:col-span-2">
                  <FancySelect
                    value={formPaymentMethod || ""}
                    onChange={(value) =>
                      setFormPaymentMethod(value as PaymentMethod)
                    }
                    options={[
                      { value: "", label: "Select method…", description: "Required when collecting payment now." },
                      ...PAYMENT_METHOD_OPTIONS,
                    ]}
                  />
                </SelectField>
              ) : null}
                </>
              ) : null}
            </div>
          </div>

          {liveBill.nightlyRate > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <BillSummary
                nights={liveBill.nights}
                nightlyRate={liveBill.nightlyRate}
                discountedNightlyRate={liveBill.discountedNightlyRate}
                discountPercent={liveBill.discountPercent}
                discountAmount={liveBill.discountAmount}
                roomChargesBefore={liveBill.roomChargesBefore}
                roomCharges={liveBill.roomCharges}
                extraCharges={liveBill.extraCharges}
                taxLabel={liveBill.taxLabel}
                taxPercent={liveBill.taxPercent}
                taxAmount={liveBill.taxAmount}
                taxAppliesToRoom={liveBill.taxAppliesToRoom}
                totalBill={liveBill.totalBill}
                rs={t.common.rs}
                paymentTiming={form.paymentTiming}
                amountPaidAtCheckIn={Number(form.amountPaidAtCheckIn) || 0}
              />
              <CashStatusCard
                paymentTiming={form.paymentTiming}
                totalBill={liveBill.totalBill}
                amountPaidAtCheckIn={Number(form.amountPaidAtCheckIn) || 0}
                rs={t.common.rs}
              />
            </div>
          ) : (
            <p className="rounded-xl bg-app px-3 py-2 text-sm text-muted">
              Select a room to see the bill for this stay.
            </p>
          )}

          {showCompanions ? (
            <div className="rounded-2xl border border-dashed border-app p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">Other guests (optional)</p>
                  <p className="text-xs text-muted">
                    Party size is {partySize}. Add companions if you want them on record.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={addCompanion}
                >
                  Add person
                </Button>
              </div>
              {companions.length === 0 ? (
                <p className="text-sm text-muted">No companions added — you can skip this.</p>
              ) : (
                <div className="space-y-3">
                  {companions.map((c, index) => (
                    <div
                      key={index}
                      className="grid gap-3 rounded-xl bg-app p-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
                    >
                      <Field label="Name">
                        <Input
                          value={c.name}
                          onChange={(e) => updateCompanion(index, { name: e.target.value })}
                          placeholder="Full name"
                        />
                      </Field>
                      <Field label="CNIC (optional)">
                        <Input
                          value={c.cnic}
                          onChange={(e) => updateCompanion(index, { cnic: e.target.value })}
                        />
                      </Field>
                      <Field label="Relation (optional)">
                        <Input
                          value={c.relation}
                          onChange={(e) => updateCompanion(index, { relation: e.target.value })}
                          placeholder="Spouse, child…"
                        />
                      </Field>
                      <div className="grid gap-2 sm:col-span-4 sm:grid-cols-3">
                        {([
                          ["photo", "Photo", c.photoPreview || c.photoUrl],
                          ["cnicFront", "CNIC front", c.cnicFrontPreview || c.cnicFrontImageUrl],
                          ["cnicBack", "CNIC back", c.cnicBackPreview || c.cnicBackImageUrl],
                        ] as const).map(([field, label, preview]) => {
                          const inputId = `companion-${index}-${field}`;
                          return (
                            <div key={field}>
                              <input
                                id={inputId}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  onPickCompanionImage(index, field, e.target.files?.[0] ?? null);
                                  e.target.value = "";
                                }}
                              />
                              <CnicUploadSlot
                                label={`${label} (optional)`}
                                preview={preview || null}
                                onPick={() => document.getElementById(inputId)?.click()}
                                onClear={() => onPickCompanionImage(index, field, null)}
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="!px-2 text-red-600"
                          onClick={() => removeCompanion(index)}
                          aria-label="Remove companion"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          <div className="rounded-2xl border border-app p-4">
            <div className="mb-3 flex items-center gap-2">
              <IdCard className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-bold">CNIC photos (optional)</p>
                <p className="text-xs text-muted">Front and back — stored on Cloudinary.</p>
              </div>
            </div>
            <input
              ref={guestPhotoRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                onPickGuestPhoto(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <input
              ref={cnicFrontRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                onPickCnic("front", e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <input
              ref={cnicBackRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                onPickCnic("back", e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <CnicUploadSlot
                label="Guest photo"
                preview={guestPhotoPreview || existingGuestPhotoUrl}
                onPick={() => guestPhotoRef.current?.click()}
                onClear={() => {
                  onPickGuestPhoto(null);
                  setExistingGuestPhotoUrl(null);
                }}
              />
              <CnicUploadSlot
                label="Front side"
                preview={cnicFrontPreview || existingCnicFrontUrl}
                onPick={() => cnicFrontRef.current?.click()}
                onClear={() => {
                  onPickCnic("front", null);
                  setExistingCnicFrontUrl(null);
                }}
              />
              <CnicUploadSlot
                label="Back side"
                preview={cnicBackPreview || existingCnicBackUrl}
                onPick={() => cnicBackRef.current?.click()}
                onClear={() => {
                  onPickCnic("back", null);
                  setExistingCnicBackUrl(null);
                }}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-app p-4">
            <div className="mb-3 flex items-center gap-2">
              <FileImage className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-bold">Additional documents (optional)</p>
                <p className="text-xs text-muted">
                  Upload multiple photos — passport, visa, other IDs. Stored on Cloudinary.
                </p>
              </div>
            </div>
            <input
              ref={additionalDocsRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                onPickAdditionalDocs(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              {existingAdditionalDocUrls.map((url, index) => (
                <div
                  key={`existing-doc-${index}`}
                  className="rounded-xl border border-dashed border-app bg-app p-3"
                >
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                    Document {index + 1}
                  </p>
                  <img
                    src={url}
                    alt={`Additional document ${index + 1}`}
                    className="h-28 w-full rounded-lg border border-app object-cover"
                  />
                  <div className="mt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => removeExistingAdditionalDoc(index)}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
              {additionalDocPreviews.map((preview, index) => (
                <div
                  key={`new-doc-${index}`}
                  className="rounded-xl border border-dashed border-app bg-app p-3"
                >
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                    New {existingAdditionalDocUrls.length + index + 1}
                  </p>
                  <img
                    src={preview}
                    alt={`New document ${index + 1}`}
                    className="h-28 w-full rounded-lg border border-app object-cover"
                  />
                  <div className="mt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => removeNewAdditionalDoc(index)}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => additionalDocsRef.current?.click()}
                className="flex min-h-[9.5rem] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-app bg-app px-3 py-6 text-muted transition hover:border-[var(--accent)]"
              >
                <ImagePlus className="h-6 w-6 opacity-50" />
                <span className="text-xs font-semibold">Add photos</span>
                <span className="text-[11px] opacity-70">Select one or more</span>
              </button>
            </div>
          </div>

          <InventoryAssignmentEditor
            items={inventoryItems}
            assignments={inventoryAssignments}
            onChange={setInventoryAssignments}
          />

          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">
              Staff & vehicle
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Checked in by">
                <Input
                  required
                  value={form.checkedInBy}
                  onChange={(e) => setForm((p) => ({ ...p, checkedInBy: e.target.value }))}
                  placeholder="Staff name"
                />
              </Field>
              <Field label="Vehicle color">
                <Input
                  value={form.vehicleColor}
                  onChange={(e) => setForm((p) => ({ ...p, vehicleColor: e.target.value }))}
                  placeholder="e.g. White"
                />
              </Field>
              <Field label="Vehicle number" className="sm:col-span-2">
                <Input
                  value={form.vehicleNumber}
                  onChange={(e) => setForm((p) => ({ ...p, vehicleNumber: e.target.value }))}
                  placeholder="e.g. LEA-1234"
                />
              </Field>
            </div>
          </div>

          <Field label={t.common.notes}>
            <TextArea
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Allergies, late arrival, special requests…"
              rows={2}
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={Boolean(openInvoice)}
        onClose={() => setAutoInvoiceCheckInId(null)}
        title={openInvoice?.number ?? "Invoice"}
        subtitle={
          openInvoice
            ? `${openInvoice.guestName} · Room ${openInvoice.roomNumber} · Overall`
            : undefined
        }
        wide
        xl
        footer={
          <>
            <Button variant="secondary" onClick={() => setAutoInvoiceCheckInId(null)}>
              Close
            </Button>
            <Button
              variant="secondary"
              icon={<Receipt className="h-4 w-4" />}
              disabled={invoiceBusy !== null}
              onClick={() => void printInvoicePos()}
            >
              {invoiceBusy === "pos" ? "Printing POS…" : "Print POS"}
            </Button>
            <Button
              variant="secondary"
              icon={<Printer className="h-4 w-4" />}
              disabled={invoiceBusy !== null}
              onClick={() => void printInvoice()}
            >
              {invoiceBusy === "print" ? "Printing…" : "Print A4"}
            </Button>
            <Button
              variant="gold"
              icon={<Download className="h-4 w-4" />}
              disabled={invoiceBusy !== null}
              onClick={() => void downloadInvoice()}
            >
              {invoiceBusy === "pdf" ? "Preparing…" : "Download PDF"}
            </Button>
          </>
        }
      >
        {openInvoice ? (
          <div className="max-h-[70vh] overflow-auto rounded-xl bg-white p-3 sm:p-5">
            <GuestInvoiceDocument
              ref={invoiceSheetRef}
              invoice={openInvoice}
              hotelName={hotelName}
              rs={t.common.rs}
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function CnicUploadSlot({
  label,
  preview,
  onPick,
  onClear,
}: {
  label: string;
  preview: string | null;
  onPick: () => void;
  onClear: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-app bg-app p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      {preview ? (
        <div className="space-y-2">
          <img
            src={preview}
            alt={label}
            className="h-28 w-full rounded-lg border border-app object-cover"
          />
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={onPick}>
              Change
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onClear}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onPick}
          className="flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg px-3 py-6 text-muted transition hover:border-[var(--accent)]"
        >
          <ImagePlus className="h-6 w-6 opacity-50" />
          <span className="text-xs font-semibold">Upload {label.toLowerCase()}</span>
        </button>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-app px-3 py-2">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 font-semibold break-all">{value}</p>
    </div>
  );
}
