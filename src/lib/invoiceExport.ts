import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

const URDU_SCRIPT_CHARACTERS =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Render an invoice DOM node to a multi-page PDF and download it. */
export async function downloadInvoicePdf(
  element: HTMLElement,
  filename: string,
) {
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

export function printInvoiceElement(element: HTMLElement, title: string) {
  const styles = `
    * { box-sizing: border-box; }
    html { font-family: Arial, Helvetica, sans-serif; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-weight: 500;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    @page { margin: 10mm; size: A4; }
    .invoice-sheet {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      border: 0 !important;
      box-shadow: none !important;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .invoice-sheet { break-after: auto; }
      thead { display: table-header-group; }
      tr, .invoice-sheet > div > div { break-inside: avoid; page-break-inside: avoid; }
    }
  `;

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

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.boxShadow = "none";
  clone.style.margin = "0";
  clone.querySelectorAll<HTMLElement>("[data-print-hide]").forEach((item) => {
    item.remove();
  });
  clone.querySelectorAll<HTMLElement>("[data-print-summary]").forEach((item) => {
    const summary = item.getAttribute("data-print-summary");
    if (summary !== null) {
      item.textContent =
        item.hasAttribute("data-print-food") &&
        URDU_SCRIPT_CHARACTERS.test(summary)
          ? "Food item"
          : summary;
    }
    item.removeAttribute("data-print-summary");
    item.removeAttribute("data-print-food");
  });

  doc.open();
  doc.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
    <style>${styles}</style></head><body></body></html>`);
  doc.close();
  doc.body.appendChild(clone);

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

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
