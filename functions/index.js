/**
 * Production email API (Nodemailer + SMTP) for Firebase Cloud Functions.
 *
 * Deploy:
 *   1) Copy SMTP_* into Google Cloud Console env for function `api`
 *      (or create functions/.env for emulator only — do not commit secrets)
 *   2) npm run deploy:email
 *   3) Deploy hosting with /api/** rewrite: npm run deploy:hosting
 */
const { onRequest } = require("firebase-functions/v2/https");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { setGlobalOptions } = require("firebase-functions/v2");
const express = require("express");
const cors = require("cors");
const nodemailer = require("nodemailer");
const admin = require("firebase-admin");
const { config: loadEnv } = require("dotenv");
const { resolve } = require("node:path");
const { existsSync } = require("node:fs");

setGlobalOptions({ region: "us-central1" });
if (admin.apps.length === 0) admin.initializeApp();

const firestore = admin.firestore();

const ACTIVITY_COLLECTIONS = {
  rooms: { section: "rooms", label: "Rooms" },
  checkIns: { section: "checkIns", label: "Check-in and guest records" },
  bookingRequests: { section: "bookings", label: "Booking requests" },
  housekeepingTasks: { section: "housekeeping", label: "Housekeeping" },
  attendance: { section: "attendance", label: "Attendance" },
  employees: { section: "employees", label: "Employees" },
  dutyRoster: { section: "dutiesRoster", label: "Duties roster" },
  menuItems: { section: "menu", label: "Menu" },
  expenses: { section: "accounts", label: "Accounts and expenses" },
  feedback: { section: "feedback", label: "Feedback" },
  users: { section: "userManagement", label: "User management" },
  roles: { section: "userManagement", label: "User management" },
  taxRates: { section: "taxRates", label: "Sales tax rates" },
};

function changedFields(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter(
    (key) =>
      key !== "createdAt" &&
      key !== "updatedAt" &&
      JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
}

async function claimEmailEvent(eventId, section, action) {
  const ref = firestore.doc(`emailNotificationEvents/${eventId}`);
  return firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const status = snapshot.exists ? snapshot.get("status") : null;
    if (status === "sent") return null;

    if (status === "sending") {
      const startedAt = snapshot.get("startedAt");
      if (startedAt && Date.now() - startedAt.toMillis() < 5 * 60 * 1000) {
        return null;
      }
    }

    transaction.set(
      ref,
      {
        status: "sending",
        section,
        action,
        startedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return ref;
  });
}

exports.sendEmailActivityAlerts = onDocumentWritten(
  { document: "{collection}/{documentId}", retry: true },
  async (event) => {
    const collectionName = event.params.collection;
    const before = event.data?.before;
    const after = event.data?.after;
    if (!before || !after) return;

    let activity = ACTIVITY_COLLECTIONS[collectionName];
    if (collectionName === "orders") {
      activity = before.exists
        ? { section: "orders", label: "Orders" }
        : { section: "counter", label: "Counter" };
    }
    if (!activity) return;

    const action = !before.exists ? "created" : !after.exists ? "deleted" : "updated";
    if (action === "updated" && changedFields(before.data(), after.data()).length === 0) {
      return;
    }

    const settingsSnapshot = await firestore
      .doc("systemSettings/emailNotifications")
      .get();
    if (!settingsSnapshot.exists) return;
    const settings = settingsSnapshot.data();
    const recipient = String(settings.recipientEmail || "").trim();
    if (
      settings.enabled !== true ||
      settings.sections?.[activity.section] !== true
    ) {
      return;
    }
    if (!recipient || !recipient.includes("@")) {
      throw new Error("Email activity alert recipient is missing or invalid.");
    }
    if (!smtpConfigured()) {
      throw new Error("SMTP is not configured for email activity alerts.");
    }

    const eventId = String(event.id).replace(/[^\w-]/g, "_");
    const logRef = await claimEmailEvent(eventId, activity.section, action);
    if (!logRef) return;

    const documentId = String(event.params.documentId);
    const subject = `${process.env.HOTEL_NAME || process.env.VITE_HOTEL_NAME || "Tabarak Hotel"} — ${activity.label} record ${action}`;
    const text = [
      `A record was ${action} in ${activity.label}.`,
      `Record reference: ${documentId}`,
      `Time (UTC): ${new Date().toISOString()}`,
      "",
      "This is an automated activity summary. Record details are not included.",
    ].join("\n");

    try {
      await createTransport().sendMail({
        from: fromAddress(),
        to: recipient,
        subject,
        text,
      });
      await logRef.update({
        status: "sent",
        sentAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (err) {
      await logRef.set(
        {
          status: "failed",
          failedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      console.error("[email-activity-alert]", err);
      throw err;
    }
  },
);

for (const p of [resolve(__dirname, ".env"), resolve(__dirname, "../.env")]) {
  if (existsSync(p)) loadEnv({ path: p, override: false });
}

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function createTransport() {
  const portNum = Number(process.env.SMTP_PORT) || 587;
  const secure =
    process.env.SMTP_SECURE === "true" ||
    process.env.SMTP_SECURE === "1" ||
    portNum === 465;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: portNum,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: String(process.env.SMTP_PASS || "").replace(/\s+/g, ""),
    },
  });
}

function fromAddress() {
  if (process.env.SMTP_FROM) return process.env.SMTP_FROM;
  const name = process.env.HOTEL_NAME || process.env.VITE_HOTEL_NAME || "Tabarak Hotel";
  return `"${name}" <${process.env.SMTP_USER}>`;
}

async function handleSend(req, res) {
  try {
    if (!smtpConfigured()) {
      return res.status(503).json({
        error:
          "SMTP is not configured on the Cloud Function. Set SMTP_HOST, SMTP_USER, SMTP_PASS in the function’s runtime environment (Vite .env alone does not work in production).",
      });
    }

    const { to, subject, text, html, replyTo, attachments } = req.body || {};
    if (!to || typeof to !== "string" || !to.includes("@")) {
      return res.status(400).json({ error: "Valid guest email (to) is required." });
    }
    if (!subject || !text) {
      return res.status(400).json({ error: "subject and text are required." });
    }

    await createTransport().sendMail({
      from: fromAddress(),
      to: to.trim(),
      subject: String(subject),
      text: String(text),
      html: html ? String(html) : undefined,
      replyTo: replyTo ? String(replyTo) : undefined,
      attachments: Array.isArray(attachments) ? attachments : undefined,
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error("[email-api]", err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to send email.",
    });
  }
}

function handleStatus(_req, res) {
  res.json({
    ok: true,
    configured: smtpConfigured(),
    hotelName: process.env.HOTEL_NAME || process.env.VITE_HOTEL_NAME || null,
  });
}

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: "3mb" }));

app.get("/api/email/status", handleStatus);
app.get("/email/status", handleStatus);
app.post("/api/send-guest-email", handleSend);
app.post("/send-guest-email", handleSend);

app.use((req, res) => {
  res.status(404).json({
    error: `Unknown email route: ${req.method} ${req.path}`,
  });
});

exports.api = onRequest(
  {
    cors: true,
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  app,
);
