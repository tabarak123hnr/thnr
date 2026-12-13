import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "../config/firebase";

export const EMAIL_ALERT_SECTIONS = [
  { id: "rooms", label: "Rooms" },
  { id: "checkIns", label: "Check-in and guest records" },
  { id: "bookings", label: "Booking requests" },
  { id: "housekeeping", label: "Housekeeping" },
  { id: "counter", label: "Counter (new orders)" },
  { id: "orders", label: "Orders (updates)" },
  { id: "menu", label: "Menu" },
  { id: "accounts", label: "Accounts and expenses" },
  { id: "employees", label: "Employees" },
  { id: "dutiesRoster", label: "Duties roster" },
  { id: "attendance", label: "Attendance" },
  { id: "feedback", label: "Feedback" },
  { id: "userManagement", label: "User management" },
  { id: "taxRates", label: "Sales tax rates" },
] as const;

export type EmailAlertSectionId = (typeof EMAIL_ALERT_SECTIONS)[number]["id"];

export type EmailAlertSettings = {
  enabled: boolean;
  recipientEmail: string;
  sections: Record<EmailAlertSectionId, boolean>;
};

const EMPTY_SECTIONS: Record<EmailAlertSectionId, boolean> = {
  rooms: false,
  checkIns: false,
  bookings: false,
  housekeeping: false,
  counter: false,
  orders: false,
  menu: false,
  accounts: false,
  employees: false,
  dutiesRoster: false,
  attendance: false,
  feedback: false,
  userManagement: false,
  taxRates: false,
};

export function defaultEmailAlertSettings(): EmailAlertSettings {
  return {
    enabled: false,
    recipientEmail: "",
    sections: { ...EMPTY_SECTIONS },
  };
}

function mapSettings(value: Record<string, unknown>): EmailAlertSettings {
  const defaults = defaultEmailAlertSettings();
  const rawSections =
    typeof value.sections === "object" && value.sections !== null
      ? (value.sections as Record<string, unknown>)
      : {};

  for (const { id } of EMAIL_ALERT_SECTIONS) {
    defaults.sections[id] = rawSections[id] === true;
  }

  return {
    enabled: value.enabled === true,
    recipientEmail:
      typeof value.recipientEmail === "string" ? value.recipientEmail : "",
    sections: defaults.sections,
  };
}

export function subscribeEmailAlertSettings(
  onData: (settings: EmailAlertSettings) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, "systemSettings", "emailNotifications"),
    (snapshot) => {
      onData(
        snapshot.exists()
          ? mapSettings(snapshot.data())
          : defaultEmailAlertSettings(),
      );
    },
    onError,
  );
}

export async function saveEmailAlertSettings(settings: EmailAlertSettings) {
  if (!auth.currentUser) throw new Error("You must be signed in.");

  const recipientEmail = settings.recipientEmail.trim().toLowerCase();
  if (
    settings.enabled &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)
  ) {
    throw new Error("Enter a valid alert email before enabling email alerts.");
  }

  const sections = defaultEmailAlertSettings().sections;
  for (const { id } of EMAIL_ALERT_SECTIONS) {
    sections[id] = settings.sections[id] === true;
  }

  await setDoc(doc(db, "systemSettings", "emailNotifications"), {
    enabled: settings.enabled,
    recipientEmail,
    sections,
    updatedAt: serverTimestamp(),
    updatedBy: auth.currentUser.uid,
  });
}
