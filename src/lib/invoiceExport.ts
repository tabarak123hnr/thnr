import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { invoiceListStatus, type GuestInvoice } from "../types/invoice";
import { roundMoney } from "./billing";
import { formatRs } from "./utils";

const INVOICE_FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Nastaliq+Urdu:wght@400;700&display=swap" rel="stylesheet" />
`;

const URDU_SCRIPT_CHARACTERS =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Wait for document fonts without hanging indefinitely if offline. */
async function waitForFonts(doc: Document, timeoutMs = 1500) {
  const ready = (doc as Document & { fonts?: FontFaceSet }).fonts?.ready;
  if (!ready) return;
  await Promise.race([
    ready.catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

async function printHtmlInHiddenFrame(
  html: string,
  title: string,
  cloneNode?: HTMLElement,
) {
  await waitForFonts(document);

  const frame = document.createElement("iframe");
  frame.title = `Print ${title}`;
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);

  const win = frame.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    frame.remove();
    throw new Error("Could not prepare the invoice for printing.");
  }

  doc.open();
  doc.write(html);
  doc.close();
  if (cloneNode) {
    doc.body.appendChild(cloneNode);
  }

  await waitForFonts(doc);

  const cleanup = () => {
    frame.remove();
  };
  win.addEventListener("afterprint", cleanup, { once: true });

  win.focus();
  setTimeout(() => {
    win.print();
    setTimeout(cleanup, 60_000);
  }, 100);
}

/** Render an invoice DOM node to a multi-page PDF and download it. */
export async function downloadInvoicePdf(
  element: HTMLElement,
  filename: string,
) {
  await waitForFonts(document);

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#ffffff",
    logging: false,
  });

  const imgData = canvas.toDataURL("image/png");
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const usableWidth = pageWidth - margin * 2;
  const imgHeight = (canvas.height * usableWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, "PNG", margin, position, usableWidth, imgHeight);
  heightLeft -= pageHeight - margin * 2;

  while (heightLeft > 0) {
    position = margin - (imgHeight - heightLeft);
    pdf.addPage();
    pdf.addImage(imgData, "PNG", margin, position, usableWidth, imgHeight);
    heightLeft -= pageHeight - margin * 2;
  }

  const name = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  pdf.save(name);
}

/** Simple / A4 print — crisp black text, loaded Inter + Urdu fonts, full readable layout. */
export async function printInvoiceElement(element: HTMLElement, title: string) {
  const styles = `
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: "Inter", "Noto Nastaliq Urdu", Arial, sans-serif;
    }
    #invoice {
      font-family: "Inter", "Noto Nastaliq Urdu", Arial, sans-serif;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      border: 0 !important;
      box-shadow: none !important;
    }
    #invoice, #invoice * {
      color: #000 !important;
      opacity: 1 !important;
      text-shadow: none !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #invoice {
      font-size: 12pt;
      font-weight: 500;
    }
    #invoice small, #invoice .text-xs {
      font-size: 10pt !important;
    }
    #invoice table, #invoice th, #invoice td, #invoice hr {
      border-color: #555 !important;
    }
    @page { size: A4; margin: 12mm; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .invoice-sheet { break-after: auto; }
      thead { display: table-header-group; }
      tr, .invoice-sheet > div > div { break-inside: avoid; page-break-inside: avoid; }
    }
  `;

  const clone = element.cloneNode(true) as HTMLElement;
  clone.id = "invoice";
  clone.style.boxShadow = "none";
  clone.style.margin = "0";

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
    ${INVOICE_FONT_LINKS}
    <style>${styles}</style></head><body></body></html>`;

  await printHtmlInHiddenFrame(html, title, clone);
}

function fmtPosDateTime(iso: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function posTypeTitle(type: GuestInvoice["type"]) {
  if (type === "overall") return "OVERALL RECEIPT";
  if (type === "restaurant") return "FOOD RECEIPT";
  if (type === "miscellaneous") return "MISC RECEIPT";
  return "ROOM RECEIPT";
}

/** Compact POS thermal receipt print (fits 58mm–80mm rolls without extra blank space). */
export async function printPosInvoice(
  invoice: GuestInvoice,
  hotelName: string,
  rs = "Rs",
) {
  const status = invoiceListStatus(invoice);
  const statusLabel =
    status === "paid" ? "PAID" : status === "partial" ? "PARTIAL" : "DUE";
  const showRoom = invoice.type === "room" || invoice.type === "overall";
  const showFood = invoice.type === "restaurant" || invoice.type === "overall";
  const showMisc = invoice.type === "miscellaneous" || invoice.type === "overall";
  const foodService = Math.max(0, invoice.foodServiceCharge ?? 0);
  const roomBase = invoice.roomChargesBefore || invoice.roomCharges;
  const roomTotal = Math.max(
    0,
    roundMoney(roomBase + invoice.otherExtras + invoice.roomTaxAmount - invoice.discountAmount),
  );
  const foodTotal = roundMoney(invoice.foodTotal + foodService + invoice.foodTaxAmount);
  const miscTotal = roundMoney(invoice.miscTotal ?? 0);

  const rows: string[] = [];
  const pushRow = (label: string, qty: string | number, total: string, isUrdu = false) => {
    const labelHtml = isUrdu
      ? `<span dir="rtl" class="ur">${escapeHtml(label)}</span>`
      : escapeHtml(label);
    rows.push(
      `<tr><td class="col-item">${labelHtml}</td><td class="col-qty">${escapeHtml(String(qty))}</td><td class="col-amt">${escapeHtml(total)}</td></tr>`,
    );
  };

  if (showRoom) {
    pushRow(
      `Room ${invoice.roomNumber} (${invoice.nights}n)`,
      invoice.nights,
      formatRs(roomBase, rs),
    );
    if (invoice.roomTaxAmount > 0) {
      const lbl = invoice.roomTaxLabel || invoice.taxLabel || "Room GST";
      const pct = invoice.roomTaxPercent ?? invoice.taxPercent;
      pushRow(pct > 0 ? `${lbl} (${pct}%)` : lbl, 1, formatRs(invoice.roomTaxAmount, rs));
    }
    if (invoice.discountAmount > 0) {
      pushRow(
        `Discount (${invoice.discountPercent}%)`,
        1,
        `-${formatRs(invoice.discountAmount, rs)}`,
      );
    }
    if (invoice.otherExtras > 0) {
      pushRow("Extras", 1, formatRs(invoice.otherExtras, rs));
    }
  }

  if (showFood) {
    for (const line of invoice.foodLines) {
      pushRow(
        line.name,
        line.qty,
        formatRs(line.amount, rs),
        URDU_SCRIPT_CHARACTERS.test(line.name),
      );
    }
    if (foodService > 0) {
      pushRow("Service charge", 1, formatRs(foodService, rs));
    }
    if (invoice.foodTaxAmount > 0) {
      const lbl = invoice.foodTaxLabel || invoice.taxLabel || "Food GST";
      const pct = invoice.foodTaxPercent ?? invoice.taxPercent;
      pushRow(pct > 0 ? `${lbl} (${pct}%)` : lbl, 1, formatRs(invoice.foodTaxAmount, rs));
    }
  }

  if (showMisc) {
    for (const line of invoice.miscLines ?? []) {
      pushRow(
        line.name,
        line.qty,
        formatRs(line.amount, rs),
        URDU_SCRIPT_CHARACTERS.test(line.name),
      );
    }
  }

  const categoryParts: string[] = [];
  if (invoice.type === "overall") {
    categoryParts.push(`Room ${formatRs(roomTotal, rs)}`);
    if (foodTotal > 0) categoryParts.push(`Food ${formatRs(foodTotal, rs)}`);
    if (miscTotal > 0) categoryParts.push(`Misc ${formatRs(miscTotal, rs)}`);
  }

  const styles = `
    * { box-sizing: border-box; }
    @page { size: 80mm auto; margin: 2mm 3mm; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: "Inter", "Noto Nastaliq Urdu", Arial, sans-serif;
    }
    #invoice, #invoice * {
      color: #000 !important;
      opacity: 1 !important;
      text-shadow: none !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #invoice {
      width: 72mm;
      max-width: 100%;
      margin: 0 auto;
      padding: 2mm 1mm;
      font-size: 9pt;
      font-weight: 500;
      line-height: 1.3;
    }
    .hdr { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 4px; }
    .hotel { margin: 0; font-size: 11.5pt; font-weight: 700; line-height: 1.2; }
    .rtype { margin: 2px 0 0; font-size: 8.5pt; font-weight: 700; letter-spacing: 0.06em; }
    .invno { margin: 2px 0 0; font-size: 8pt; font-weight: 600; }
    .meta { border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 4px; font-size: 8.5pt; }
    .meta p { margin: 1px 0; display: flex; justify-content: space-between; gap: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
    th, td { padding: 2.5px 2px; border-bottom: 1px dotted #555; vertical-align: top; }
    th { border-top: 1px solid #000; border-bottom: 1px solid #000; font-size: 8pt; font-weight: 700; text-transform: uppercase; }
    .col-item { text-align: left; word-break: break-word; }
    .col-qty { text-align: center; white-space: nowrap; width: 26px; }
    .col-amt { text-align: right; white-space: nowrap; font-weight: 600; }
    .ur { font-family: "Noto Nastaliq Urdu", "Inter", Arial, sans-serif; line-height: 1.75; display: inline-block; }
    .totals { border-top: 1px solid #000; margin-top: 4px; padding-top: 4px; font-size: 9pt; }
    .trow { display: flex; justify-content: space-between; margin: 1.5px 0; }
    .grand { font-size: 11pt; font-weight: 700; border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 3px 0; margin: 3px 0; }
    .cats { font-size: 8pt; margin: 3px 0 0; text-align: center; border-top: 1px dotted #555; padding-top: 3px; }
    .foot { margin: 5px 0 0; text-align: center; font-size: 8pt; font-weight: 600; border-top: 1px dashed #000; padding-top: 4px; }
  `;

  const body = `
    <div id="invoice">
      <div class="hdr">
        <p class="hotel">${escapeHtml(hotelName)}</p>
        <p class="rtype">${escapeHtml(posTypeTitle(invoice.type))}</p>
        <p class="invno">${escapeHtml(invoice.number)} · ${escapeHtml(fmtPosDateTime(invoice.issuedAt))}</p>
      </div>
      <div class="meta">
        <p><span><strong>${escapeHtml(invoice.guestName)}</strong></span><span>Rm <strong>${escapeHtml(invoice.roomNumber)}</strong></span></p>
        ${invoice.phone ? `<p><span>Ph: ${escapeHtml(invoice.phone)}</span><span>${escapeHtml(invoice.stayStatus === "checked_in" ? "In house" : "Checked out")}</span></p>` : ""}
        <p><span>In: ${escapeHtml(fmtPosDateTime(invoice.checkInAt))}</span><span>Out: ${escapeHtml(fmtPosDateTime(invoice.checkOutAt))}</span></p>
      </div>
      <table>
        <thead>
          <tr><th class="col-item">Item</th><th class="col-qty">Qty</th><th class="col-amt">Amt</th></tr>
        </thead>
        <tbody>${rows.join("")}</tbody>
      </table>
      <div class="totals">
        <div class="trow grand"><span>GRAND TOTAL</span><span>${escapeHtml(formatRs(invoice.totalBill, rs))}</span></div>
        <div class="trow"><span>Paid (${escapeHtml(statusLabel)}${invoice.paymentMethod ? ` · ${escapeHtml(invoice.paymentMethod)}` : ""})</span><span>${escapeHtml(formatRs(invoice.amountPaid, rs))}</span></div>
        <div class="trow"><strong>Balance Due</strong><strong>${escapeHtml(formatRs(invoice.balanceDue, rs))}</strong></div>
      </div>
      ${categoryParts.length > 1 ? `<p class="cats">${escapeHtml(categoryParts.join(" · "))}</p>` : ""}
      <p class="foot">Thank you! · ${escapeHtml(hotelName)}</p>
    </div>
  `;

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>POS ${escapeHtml(invoice.number)}</title>
    ${INVOICE_FONT_LINKS}
    <style>${styles}</style></head><body>${body}</body></html>`;

  await printHtmlInHiddenFrame(html, `POS ${invoice.number}`);
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
