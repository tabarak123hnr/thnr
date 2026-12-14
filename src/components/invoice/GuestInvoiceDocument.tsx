import { forwardRef, type CSSProperties } from "react";
import type { GuestInvoice } from "../../types/invoice";
import { invoiceListStatus } from "../../types/invoice";
import { roundMoney } from "../../lib/billing";
import { paymentPlanLabel, paymentStatusLabel } from "../../lib/paymentDisplay";
import { formatRs } from "../../lib/utils";

/** Ink-friendly palette — white paper, high-contrast black text, crisp rules. */
const INK = "#000000";
const MUTED = "#111111";
const LINE = "#555555";
const RULE = "#000000";
const PAPER = "#ffffff";
const INVOICE_FONT = '"Inter", "Noto Nastaliq Urdu", Arial, sans-serif';
const URDU_CHAR_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function fmtDate(iso: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function fmtDateTime(iso: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function fmtMoney(n: number, rs: string) {
  return formatRs(n, rs);
}

export const GuestInvoiceDocument = forwardRef<
  HTMLDivElement,
  { invoice: GuestInvoice; hotelName: string; rs?: string }
>(function GuestInvoiceDocument({ invoice, hotelName, rs = "Rs" }, ref) {
  const isFood = invoice.type === "restaurant";
  const isMisc = invoice.type === "miscellaneous";
  const isOverall = invoice.type === "overall";
  const showRoom = invoice.type === "room" || isOverall;
  const showFood = isFood || isOverall;
  const showMisc = isMisc || isOverall;
  const status = invoiceListStatus(invoice);
  const statusLabel =
    status === "paid" ? "Paid" : status === "partial" ? "Partial" : "Due";
  const roomGstPending =
    isOverall && invoice.paymentTiming === "due_on_checkout" && invoice.roomTaxAmount <= 0;
  const roomBase = invoice.roomChargesBefore || invoice.roomCharges;
  const roomCardTotal = Math.max(
    0,
    roundMoney(roomBase + invoice.otherExtras + invoice.roomTaxAmount - invoice.discountAmount),
  );
  const foodService = Math.max(0, invoice.foodServiceCharge ?? 0);
  const foodCardTotal = roundMoney(
    invoice.foodTotal + foodService + invoice.foodTaxAmount,
  );
  const miscCardTotal = roundMoney(invoice.miscTotal ?? 0);
  const roomTaxLabel = invoice.roomTaxLabel || invoice.taxLabel || "GST";
  const roomTaxPercent = invoice.roomTaxPercent ?? invoice.taxPercent;
  const foodTaxLabel = invoice.foodTaxLabel || invoice.taxLabel || "GST";
  const foodTaxPercent = invoice.foodTaxPercent ?? invoice.taxPercent;

  return (
    <div
      ref={ref}
      id="invoice"
      className="invoice-sheet"
      style={{
        width: "800px",
        maxWidth: "100%",
        margin: "0 auto",
        background: PAPER,
        color: INK,
        fontFamily: INVOICE_FONT,
        fontSize: 14,
        fontWeight: 500,
        border: `1px solid ${RULE}`,
        boxSizing: "border-box",
      }}
    >
      <div style={{ padding: "32px 36px 28px" }}>
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 24,
            marginBottom: 28,
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <p style={eyebrow}>
              {isOverall
                ? "Overall invoice"
                : isFood
                  ? "Restaurant invoice"
                  : isMisc
                    ? "Miscellaneous invoice"
                    : "Room invoice"}
            </p>
            <h1
              style={{
                margin: "4px 0 0",
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: INK,
                lineHeight: 1.15,
              }}
            >
              {hotelName}
            </h1>
            <p style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 500, color: MUTED, lineHeight: 1.55 }}>
              Tabarak Hotel &amp; Restaurant
              <br />
              {isOverall
                ? "Combined room, food, and miscellaneous bill for this stay"
                : isFood
                  ? "Food / room service bill (separate from room folio)"
                  : isMisc
                    ? "Miscellaneous bill (laundry, bedsheet, etc. - exempt from GST)"
                    : "Accommodation folio (separate from food bills)"}
            </p>
          </div>

          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div
              style={{
                display: "inline-block",
                border: `1px solid ${RULE}`,
                padding: "10px 14px",
                textAlign: "left",
                background: PAPER,
                minWidth: 160,
              }}
            >
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: INK }}>
                NO. {invoice.number}
              </p>
              <p style={{ margin: "6px 0 0", fontSize: 12, fontWeight: 500, color: MUTED }}>
                Issued {fmtDate(invoice.issuedAt)}
              </p>
            </div>
            <p
              style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 500, color: MUTED }}
            >
              Status: <strong style={{ color: INK }}>{statusLabel}</strong>
            </p>
            {invoice.paymentMethod ? (
              <p
                style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 500, color: MUTED }}
              >
                Payment: <strong style={{ color: INK }}>{invoice.paymentMethod}</strong>
              </p>
            ) : null}
            <p style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 500, color: MUTED }}>
              Stay:{" "}
              <strong style={{ color: INK }}>
                {invoice.stayStatus === "checked_in" ? "In house" : "Checked out"}
              </strong>
            </p>
          </div>
        </div>

        {/* Bill to / Stay */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 24,
            marginBottom: 20,
          }}
        >
          <div>
            <p style={sectionLabel}>Bill to</p>
            <p style={partyName}>{invoice.guestName}</p>
            {invoice.phone ? <p style={partyLine}>{invoice.phone}</p> : null}
            {invoice.email ? <p style={partyLine}>{invoice.email}</p> : null}
            {invoice.cnic ? <p style={partyLine}>CNIC {invoice.cnic}</p> : null}
            {invoice.nationality ? (
              <p style={partyLine}>{invoice.nationality}</p>
            ) : null}
          </div>
          <div>
            <p style={sectionLabel}>{isFood ? "Service to" : isMisc ? "Charged to" : "Stay details"}</p>
            <p style={partyName}>Room {invoice.roomNumber}</p>
            <p style={partyLine}>Check-in · {fmtDateTime(invoice.checkInAt)}</p>
            <p style={partyLine}>Check-out · {fmtDateTime(invoice.checkOutAt)}</p>
            {!isFood && !isMisc ? (
              <p style={partyLine}>
                {invoice.nights} night{invoice.nights === 1 ? "" : "s"} · {invoice.adults}{" "}
                adult{invoice.adults === 1 ? "" : "s"}
                {invoice.children > 0 ? ` · ${invoice.children} child(ren)` : ""}
              </p>
            ) : isMisc ? (
              <p style={partyLine}>Miscellaneous charges for this stay (exempt from GST)</p>
            ) : (
              <p style={partyLine}>Room service / restaurant charges for this stay</p>
            )}
          </div>
        </div>

        <p
          style={{
            margin: "0 0 14px",
            fontSize: 12,
            fontStyle: "italic",
            fontWeight: 500,
            color: MUTED,
            textAlign: "right",
          }}
        >
          Payment: {paymentStatusLabel(invoice.paymentStatus)} · Plan:{" "}
          {paymentPlanLabel(invoice.paymentTiming)}
        </p>

        {/* Line items */}
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: 14,
          }}
        >
          <thead>
            <tr>
              <th style={thLeft}>Description</th>
              <th style={thCenter}>Qty</th>
              <th style={thRight}>Price</th>
              <th style={thRight}>Total</th>
            </tr>
          </thead>
          <tbody>
            {showRoom ? (
              <>
                <tr>
                  <td style={tdLeft}>
                    Room {invoice.roomNumber} — accommodation
                    <small style={{ display: "block", fontSize: 12, fontWeight: 500, color: MUTED, marginTop: 2 }}>
                      {invoice.nights} night{invoice.nights === 1 ? "" : "s"} @{" "}
                      {fmtMoney(invoice.nightlyRate, rs)}
                      {invoice.discountPercent > 0
                        ? ` · ${invoice.discountPercent}% off`
                        : ""}
                    </small>
                  </td>
                  <td style={tdCenter}>{invoice.nights}</td>
                  <td style={tdRight}>{fmtMoney(invoice.nightlyRate, rs)}</td>
                  <td style={{ ...tdRight, fontWeight: 700 }}>
                    {fmtMoney(invoice.roomChargesBefore || invoice.roomCharges, rs)}
                  </td>
                </tr>
                {invoice.roomTaxAmount > 0 ? (
                  <tr>
                    <td style={tdLeft}>
                      {roomTaxLabel}
                      <small style={{ display: "block", fontSize: 12, fontWeight: 500, color: MUTED, marginTop: 2 }}>
                        {roomTaxPercent}% sales tax
                      </small>
                    </td>
                    <td style={tdCenter}>1</td>
                    <td style={tdRight}>{fmtMoney(invoice.roomTaxAmount, rs)}</td>
                    <td style={{ ...tdRight, fontWeight: 700 }}>
                      {fmtMoney(invoice.roomTaxAmount, rs)}
                    </td>
                  </tr>
                ) : null}
                {invoice.discountPercent > 0 && invoice.discountAmount > 0 ? (
                  <tr>
                    <td style={tdLeft}>
                      Discount
                      <small style={{ display: "block", fontSize: 12, fontWeight: 500, color: MUTED, marginTop: 2 }}>
                        {invoice.discountPercent}% off
                      </small>
                    </td>
                    <td style={tdCenter}>1</td>
                    <td style={tdRight}>−{fmtMoney(invoice.discountAmount, rs)}</td>
                    <td style={{ ...tdRight, fontWeight: 700 }}>
                      −{fmtMoney(invoice.discountAmount, rs)}
                    </td>
                  </tr>
                ) : null}
                {invoice.otherExtras > 0 ? (
                  <tr>
                    <td style={tdLeft}>Extras / miscellaneous</td>
                    <td style={tdCenter}>1</td>
                    <td style={tdRight}>{fmtMoney(invoice.otherExtras, rs)}</td>
                    <td style={{ ...tdRight, fontWeight: 700 }}>
                      {fmtMoney(invoice.otherExtras, rs)}
                    </td>
                  </tr>
                ) : null}
              </>
            ) : null}
            {showFood
              ? invoice.foodLines.map((line, i) => {
                  const isUrdu = URDU_CHAR_RE.test(line.name);
                  return (
                    <tr key={`${line.orderToken}-${i}`}>
                      <td style={tdLeft}>
                        <span
                          dir={isUrdu ? "rtl" : "auto"}
                          style={
                            isUrdu
                              ? {
                                  display: "inline-block",
                                  fontFamily: '"Noto Nastaliq Urdu", "Inter", Arial, sans-serif',
                                  lineHeight: 1.9,
                                }
                              : undefined
                          }
                        >
                          {line.name}
                        </span>
                        <small style={{ display: "block", fontSize: 12, fontWeight: 500, color: MUTED, marginTop: 2 }}>
                          {line.orderToken} · {line.paymentStatus === "paid" ? "Paid" : "Due"}
                        </small>
                      </td>
                      <td style={tdCenter}>{line.qty}</td>
                      <td style={tdRight}>{fmtMoney(line.unitPrice, rs)}</td>
                      <td style={{ ...tdRight, fontWeight: 700 }}>
                        {fmtMoney(line.amount, rs)}
                      </td>
                    </tr>
                  );
                })
              : null}
            {showFood && foodService > 0 ? (
              <tr>
                <td style={tdLeft}>Service charge</td>
                <td style={tdCenter}>1</td>
                <td style={tdRight}>{fmtMoney(foodService, rs)}</td>
                <td style={{ ...tdRight, fontWeight: 700 }}>
                  {fmtMoney(foodService, rs)}
                </td>
              </tr>
            ) : null}
            {showFood && invoice.foodTaxAmount > 0 ? (
              <tr>
                <td style={tdLeft}>
                  {foodTaxLabel}
                  <small style={{ display: "block", fontSize: 12, fontWeight: 500, color: MUTED, marginTop: 2 }}>
                    {foodTaxPercent}% sales tax
                  </small>
                </td>
                <td style={tdCenter}>1</td>
                <td style={tdRight}>{fmtMoney(invoice.foodTaxAmount, rs)}</td>
                <td style={{ ...tdRight, fontWeight: 700 }}>
                  {fmtMoney(invoice.foodTaxAmount, rs)}
                </td>
              </tr>
            ) : null}
            {showMisc
              ? (invoice.miscLines ?? []).map((line, i) => (
                  <tr key={`${line.billNumber}-${i}`}>
                    <td style={tdLeft}>{line.name}</td>
                    <td style={tdCenter}>{line.qty}</td>
                    <td style={tdRight}>{fmtMoney(line.unitPrice, rs)}</td>
                    <td style={{ ...tdRight, fontWeight: 700 }}>
                      {fmtMoney(line.amount, rs)}
                    </td>
                  </tr>
                ))
              : null}
            <tr>
              <td colSpan={3} style={tdSettlementLabel}>Total amount</td>
              <td style={tdGrandTotalValue}>{fmtMoney(invoice.totalBill, rs)}</td>
            </tr>
            <tr>
              <td colSpan={3} style={tdSettlementLabel}>Amount paid</td>
              <td style={tdSettlementValue}>{fmtMoney(invoice.amountPaid, rs)}</td>
            </tr>
            <tr>
              <td colSpan={3} style={tdSettlementLabel}>Balance due</td>
              <td style={tdSettlementValue}>{fmtMoney(invoice.balanceDue, rs)}</td>
            </tr>
          </tbody>
        </table>

              {/* Overall Stay Category Breakdown (for combined folio) */}
              {isOverall ? (
                <div style={{ marginTop: 24, paddingTop: 18, borderTop: `1px solid ${LINE}` }}>
                  <p style={summaryHeading}>Stay Folio Summary</p>
                  {roomGstPending ? (
                    <p style={{ margin: "0 0 10px", fontSize: 12, fontWeight: 500, color: MUTED }}>
                      Room GST will be added when the due room bill is cleared at checkout.
                    </p>
                  ) : null}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        invoice.miscTotal && invoice.miscTotal > 0
                          ? "repeat(auto-fit, minmax(180px, 1fr))"
                          : "1fr 1fr",
                      gap: 16,
                    }}
                  >
                    <div style={summaryPanel}>
                      <p style={summaryHeading}>Room breakdown</p>
                      <div style={totalRow}>
                        <span style={{ color: MUTED }}>Room subtotal</span>
                        <span>{fmtMoney(roomBase, rs)}</span>
                      </div>
                      {invoice.otherExtras > 0 ? (
                        <div style={totalRow}>
                          <span style={{ color: MUTED }}>Extras</span>
                          <span>{fmtMoney(invoice.otherExtras, rs)}</span>
                        </div>
                      ) : null}
                      {invoice.roomTaxAmount > 0 ? (
                        <div style={totalRow}>
                          <span style={{ color: MUTED }}>Room GST</span>
                          <span>{fmtMoney(invoice.roomTaxAmount, rs)}</span>
                        </div>
                      ) : null}
                      {invoice.discountAmount > 0 ? (
                        <div style={totalRow}>
                          <span style={{ color: MUTED }}>Discount</span>
                          <span>−{fmtMoney(invoice.discountAmount, rs)}</span>
                        </div>
                      ) : null}
                      <div
                        style={{
                          ...totalRow,
                          marginTop: 6,
                          borderTop: `1px solid ${LINE}`,
                          paddingTop: 8,
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ color: MUTED }}>Room total</span>
                        <span>{fmtMoney(roomCardTotal, rs)}</span>
                      </div>
                    </div>

                    <div style={summaryPanel}>
                      <p style={summaryHeading}>Food breakdown</p>
                      <div style={totalRow}>
                        <span style={{ color: MUTED }}>Food subtotal</span>
                        <span>{fmtMoney(invoice.foodTotal, rs)}</span>
                      </div>
                      {foodService > 0 ? (
                        <div style={totalRow}>
                          <span style={{ color: MUTED }}>Service charge</span>
                          <span>{fmtMoney(foodService, rs)}</span>
                        </div>
                      ) : null}
                      {invoice.foodTaxAmount > 0 ? (
                        <div style={totalRow}>
                          <span style={{ color: MUTED }}>Food GST</span>
                          <span>{fmtMoney(invoice.foodTaxAmount, rs)}</span>
                        </div>
                      ) : null}
                      <div
                        style={{
                          ...totalRow,
                          marginTop: 6,
                          borderTop: `1px solid ${LINE}`,
                          paddingTop: 8,
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ color: MUTED }}>Food total</span>
                        <span>{fmtMoney(foodCardTotal, rs)}</span>
                      </div>
                    </div>

                    {miscCardTotal > 0 ? (
                      <div style={summaryPanel}>
                        <p style={summaryHeading}>Miscellaneous (No GST)</p>
                        <div style={totalRow}>
                          <span style={{ color: MUTED }}>Misc subtotal</span>
                          <span>{fmtMoney(miscCardTotal, rs)}</span>
                        </div>
                        <div style={totalRow}>
                          <span style={{ color: MUTED }}>GST (0% Exempt)</span>
                          <span>{fmtMoney(0, rs)}</span>
                        </div>
                        <div
                          style={{
                            ...totalRow,
                            marginTop: 6,
                            borderTop: `1px solid ${LINE}`,
                            paddingTop: 8,
                            fontWeight: 700,
                          }}
                        >
                          <span style={{ color: MUTED }}>Misc total</span>
                          <span>{fmtMoney(miscCardTotal, rs)}</span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

        {/* Footer */}
        <div
          style={{
            marginTop: 40,
            paddingTop: 22,
            borderTop: `1px solid ${LINE}`,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 28,
          }}
        >
          <div>
            <p style={footerTitle}>Terms &amp; conditions</p>
            <ul
              style={{
                ...footerBody,
                padding: 0,
                paddingLeft: 16,
                listStyleType: "disc",
              }}
            >
              <li>Extra mattress: Rs 2,000 per day</li>
              <li>Mandatory check-in: 2:00 PM</li>
              <li>Mandatory check-out: 11:00 AM</li>
              <li>
                Late check-out fine: Rs 1,500 per hour; after 3 hours, full day
                rent
              </li>
            </ul>
          </div>
          <div>
            <p style={footerTitle}>Payment information</p>
            <p style={footerBody}>
              Please settle any balance due before or at check-out.
              <br />
              Status: {statusLabel} · {paymentPlanLabel(invoice.paymentTiming)}
              {invoice.paymentMethod ? (
                <>
                  <br />
                  Method: {invoice.paymentMethod}
                </>
              ) : null}
            </p>
          </div>
        </div>

        {/* Signature lines for printed copies */}
        <div
          style={{
            marginTop: 36,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 48,
          }}
        >
          <div>
            <div
              style={{
                borderBottom: `1px solid ${RULE}`,
                height: 44,
                marginBottom: 8,
              }}
            />
            <p
              style={{
                margin: 0,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: MUTED,
              }}
            >
              Guest signature
            </p>
          </div>
          <div>
            <div
              style={{
                borderBottom: `1px solid ${RULE}`,
                height: 44,
                marginBottom: 8,
              }}
            />
            <p
              style={{
                margin: 0,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: MUTED,
              }}
            >
              Signature of entity
            </p>
          </div>
        </div>

        <p
          style={{
            margin: "28px 0 0",
            textAlign: "center",
            fontSize: 12,
            fontWeight: 500,
            color: MUTED,
          }}
        >
          {isFood
            ? "Thank you for dining with us"
            : isMisc
              ? "Thank you for choosing our services"
              : "Thank you for staying with us"} ·{" "}
          {hotelName}
        </p>
      </div>
    </div>
  );
});

const eyebrow: CSSProperties = {
  margin: 0,
  fontSize: 12,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  color: MUTED,
  fontWeight: 700,
};

const sectionLabel: CSSProperties = {
  margin: 0,
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  color: MUTED,
};

const summaryHeading: CSSProperties = {
  margin: "0 0 8px",
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  color: MUTED,
};

const summaryPanel: CSSProperties = {
  border: `1px solid ${LINE}`,
  padding: "14px 16px 12px",
  background: PAPER,
};

const partyName: CSSProperties = {
  margin: "6px 0 0",
  fontSize: 16,
  fontWeight: 700,
  color: INK,
};

const partyLine: CSSProperties = {
  margin: "4px 0 0",
  fontSize: 13,
  fontWeight: 500,
  color: MUTED,
  lineHeight: 1.45,
};

const thCell: CSSProperties = {
  padding: "10px 6px",
  borderBottom: `1px solid ${RULE}`,
  borderTop: `1px solid ${RULE}`,
  fontSize: 12,
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  fontWeight: 700,
  color: INK,
  background: PAPER,
};

const thLeft: CSSProperties = { ...thCell, textAlign: "left" };
const thCenter: CSSProperties = { ...thCell, textAlign: "center" };
const thRight: CSSProperties = { ...thCell, textAlign: "right" };

const tdLeft: CSSProperties = {
  padding: "12px 6px",
  borderBottom: `1px solid ${LINE}`,
  verticalAlign: "top",
  color: INK,
  fontWeight: 500,
  background: PAPER,
};
const tdCenter: CSSProperties = { ...tdLeft, textAlign: "center" };
const tdRight: CSSProperties = { ...tdLeft, textAlign: "right" };

const tdGrandTotalValue: CSSProperties = {
  border: `1px solid ${RULE}`,
  padding: "8px 10px",
  textAlign: "left",
  fontSize: 14,
  fontWeight: 700,
  color: INK,
  background: PAPER,
  boxSizing: "border-box",
};

const tdSettlementLabel: CSSProperties = {
  border: `1px solid ${RULE}`,
  padding: "7px 10px",
  textAlign: "left",
  fontSize: 13,
  fontWeight: 700,
  color: INK,
  background: PAPER,
  boxSizing: "border-box",
};

const tdSettlementValue: CSSProperties = {
  border: `1px solid ${RULE}`,
  padding: "7px 10px",
  textAlign: "left",
  fontSize: 13,
  fontWeight: 700,
  color: INK,
  background: PAPER,
  boxSizing: "border-box",
};

const totalRow: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "5px 0",
  fontSize: 14,
  fontWeight: 500,
  color: INK,
  background: PAPER,
};

const footerTitle: CSSProperties = {
  margin: 0,
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  color: INK,
};

const footerBody: CSSProperties = {
  margin: "8px 0 0",
  fontSize: 12,
  fontWeight: 500,
  color: MUTED,
  lineHeight: 1.55,
};
