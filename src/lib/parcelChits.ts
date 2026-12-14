import { parcelLineQty, parcelLineTotal, type ParcelLine } from "../types/parcel";
import { formatRs } from "./utils";

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type ParcelChitPrintInput = {
  token: string;
  customerName: string;
  customerPhone: string;
  notes: string;
  paymentStatus: "paid" | "due";
  lines: ParcelLine[];
  amount: number;
  rs?: string;
  brand?: string;
};

const PRINT_FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Nastaliq+Urdu:wght@400;700&display=swap" rel="stylesheet" />
`;

const PRINT_STYLES = `
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 12px;
      font-family: "Inter", "Noto Nastaliq Urdu", Arial, sans-serif;
      font-weight: 500;
      color: #000;
      background: #fff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      max-width: 360px;
      margin: 0 auto 18px;
      border: 1px solid #000;
      padding: 14px 16px;
      page-break-after: always;
    }
    .page:last-child { page-break-after: auto; }
    header { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 10px; margin-bottom: 12px; }
    .brand { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #000; }
    .channel { margin: 4px 0 0; font-size: 18px; font-weight: 700; color: #000; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; margin-bottom: 12px; font-size: 12px; }
    .meta span { display: block; color: #000; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
    .meta strong { font-size: 13px; color: #000; }
    .item { text-align: center; padding: 14px 8px; border: 1px dashed #555; margin-bottom: 10px; }
    .name { margin: 0; font-size: 20px; font-weight: 700; color: #000; }
    .name-ur { margin: 6px 0 0; font-size: 16px; font-family: "Noto Nastaliq Urdu", "Inter", Arial, sans-serif; line-height: 1.9; color: #000; }
    .qty { margin: 8px 0 0; font-size: 13px; font-weight: 500; color: #000; }
    .price { margin: 8px 0 0; font-size: 20px; font-weight: 700; color: #000; }
    .customer, .notes, .foot { font-size: 12px; font-weight: 500; color: #000; margin: 8px 0 0; }
    .foot { border-top: 1px dashed #555; padding-top: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { border-bottom: 1px solid #555; padding: 6px 4px; text-align: left; color: #000; }
    th { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #000; border-top: 1px solid #555; }
    .num { text-align: right; white-space: nowrap; }
    .total { margin: 14px 0 0; font-size: 20px; font-weight: 700; text-align: right; color: #000; }
    @page { margin: 8mm; size: A5; }
    @media print {
      body { padding: 0; color: #000 !important; }
      body * { color: #000 !important; opacity: 1 !important; text-shadow: none !important; }
      .page { border-color: #000; margin: 0 auto 0; max-width: none; }
    }
  `;

function buildPrintHtml(input: ParcelChitPrintInput) {
  const rs = input.rs || "Rs";
  const brand = input.brand || "Tabarak Hotel & Restaurant";
  const when = new Date().toLocaleString();

  const chitPages = input.lines
    .map((line, index) => {
      const qty = parcelLineQty(line);
      const lineTotal = parcelLineTotal(line);
      return `
      <section class="chit page">
        <header>
          <p class="brand">${escapeHtml(brand)}</p>
          <p class="channel">PARCEL CHIT</p>
        </header>
        <div class="meta">
          <div><span>Order</span><strong>${escapeHtml(input.token)}</strong></div>
          <div><span>Chit</span><strong>${escapeHtml(line.chitNo)}</strong></div>
          <div><span>Dish</span><strong>#${index + 1} of ${input.lines.length}</strong></div>
          <div><span>Time</span><strong>${escapeHtml(when)}</strong></div>
        </div>
        <div class="item">
          <p class="name">${escapeHtml(line.name)}</p>
          ${line.nameUr ? `<p class="name-ur">${escapeHtml(line.nameUr)}</p>` : ""}
          <p class="qty">Qty: ${qty}</p>
          <p class="price">${escapeHtml(formatRs(lineTotal, rs))}</p>
          <p class="qty">@ ${escapeHtml(formatRs(line.unitPrice, rs))} each</p>
        </div>
        ${
          input.customerName || input.customerPhone
            ? `<p class="customer">${escapeHtml(
                [input.customerName, input.customerPhone].filter(Boolean).join(" · "),
              )}</p>`
            : ""
        }
        <p class="foot">Kitchen slip · ${escapeHtml(input.paymentStatus.toUpperCase())}</p>
      </section>`;
    })
    .join("");

  const billRows = input.lines
    .map((line) => {
      const qty = parcelLineQty(line);
      return `
      <tr>
        <td>${escapeHtml(line.chitNo)}</td>
        <td>${escapeHtml(line.name)}</td>
        <td class="num">${qty}</td>
        <td class="num">${escapeHtml(formatRs(parcelLineTotal(line), rs))}</td>
      </tr>`;
    })
    .join("");

  const billPage = `
    <section class="bill page">
      <header>
        <p class="brand">${escapeHtml(brand)}</p>
        <p class="channel">PARCEL BILL (COMBINED)</p>
      </header>
      <div class="meta">
        <div><span>Order</span><strong>${escapeHtml(input.token)}</strong></div>
        <div><span>Chits</span><strong>${input.lines.length}</strong></div>
        <div><span>Time</span><strong>${escapeHtml(when)}</strong></div>
        <div><span>Payment</span><strong>${escapeHtml(input.paymentStatus.toUpperCase())}</strong></div>
      </div>
      ${
        input.customerName || input.customerPhone
          ? `<p class="customer">${escapeHtml(
              [input.customerName, input.customerPhone].filter(Boolean).join(" · "),
            )}</p>`
          : ""
      }
      <table>
        <thead>
          <tr>
            <th>Chit</th>
            <th>Item</th>
            <th class="num">Qty</th>
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>${billRows}</tbody>
      </table>
      <p class="total">Total ${escapeHtml(formatRs(input.amount, rs))}</p>
      ${input.notes ? `<p class="notes">Notes: ${escapeHtml(input.notes)}</p>` : ""}
      <p class="foot">One chit per dish line · combined total above.</p>
    </section>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Parcel ${escapeHtml(input.token)}</title>
    ${PRINT_FONT_LINKS}
    <style>${PRINT_STYLES}</style></head><body>${chitPages}${billPage}</body></html>`;
}

export type ParcelPrintResult =
  | { ok: true }
  | { ok: false; reason: "blocked" | "failed"; message: string };

/** Call synchronously from a click handler before any await (keeps pop-up allowed). */
export function openParcelPrintWindow() {
  return window.open("", "_blank", "width=720,height=900");
}

export function closeParcelPrintWindow(win: Window | null | undefined) {
  if (!win || win.closed) return;
  try {
    win.close();
  } catch {
    // ignore
  }
}

export function renderParcelPrintDocument(win: Window, input: ParcelChitPrintInput) {
  win.document.open();
  win.document.write(buildPrintHtml(input));
  win.document.close();
  win.focus();
  // Dialog opens when a printer is available; user can Cancel — order is already saved.
  const triggerPrint = () => {
    setTimeout(() => {
      try {
        win.print();
      } catch {
        // No printer / print API unavailable — leave the preview window open for later.
      }
    }, 200);
  };
  const ready = (win.document as Document & { fonts?: FontFaceSet }).fonts?.ready;
  if (ready) {
    void Promise.race([
      ready.catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]).then(triggerPrint);
  } else {
    triggerPrint();
  }
}

/**
 * Best-effort print. Never throws — callers should save the order regardless of result.
 * Pass a window opened on the click (before await) when possible.
 */
export function tryPrintParcelChits(
  input: ParcelChitPrintInput,
  existingWin?: Window | null,
): ParcelPrintResult {
  const ownedWindow = !existingWin;
  const win = existingWin ?? openParcelPrintWindow();
  if (!win) {
    return {
      ok: false,
      reason: "blocked",
      message:
        "Print preview blocked. Order is still saved — allow pop-ups and use Reprint when you have a printer.",
    };
  }

  try {
    renderParcelPrintDocument(win, input);
    return { ok: true };
  } catch {
    if (ownedWindow) closeParcelPrintWindow(win);
    return {
      ok: false,
      reason: "failed",
      message:
        "Could not open print preview. Order is still saved — use Reprint later.",
    };
  }
}

/** Same as tryPrint but throws (for places that want explicit handling). */
export function printParcelChits(input: ParcelChitPrintInput, existingWin?: Window | null) {
  const result = tryPrintParcelChits(input, existingWin);
  if (!result.ok) throw new Error(result.message);
}
