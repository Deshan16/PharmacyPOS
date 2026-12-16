/**
 * @fileoverview Thermal POS receipt PDF generation and local filesystem persistence.
 *
 * The layout follows the shop's invoice: logo, shop details, invoice / date / cashier / customer
 * lines, a small table (# PDT, QTY, UP, SUB), the totals block and a thank-you message.
 *
 * Uses a two-pass rendering strategy with `jsPDF`: the receipt is drawn once on a very tall
 * page only to find out how tall it really is, then drawn again on a page of exactly that height
 * (80mm thermal rolls have no fixed length).
 *
 * The shop's name, address and message live in `shop.ts`. The logo is the image file
 * `src/assets/logo.png` (or `.jpg`); with no file, no logo is printed.
 */

import jsPDF from "jspdf";
import Decimal from "decimal.js";
import { BaseDirectory, mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { Order, OrderInfo } from "./cart";
import { SHOP } from "./shop";

/** Standard 80mm thermal receipt paper width in millimeters. */
const W = 80;
/** Horizontal and vertical page margin in millimeters. */
const M = 4;
/** Width available for text. */
const INNER_W = W - 2 * M;
/** Vertical line height step in millimeters for 8pt Courier text. */
const LINE = 4.2;
const FONT = 8;

/** Right-hand edges of the item table columns, in millimeters. */
const COL_SUB = W - M;
const COL_UP = COL_SUB - 22;
const COL_QTY = COL_UP - 22;

/** The logo is scaled to fit inside this box (millimeters). */
const LOGO_MAX_W = 36;
const LOGO_MAX_H = 32;

export const PAYMENT_LABEL: Record<string, string> = { cash: "Cash", card: "Card", qr: "QR Payment" };

// ---------------------------------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------------------------------

export interface Logo {
    bytes: Uint8Array;
    format: "PNG" | "JPEG";
    /** height / width */
    ratio: number;
}

// Vite finds the file at build time. If it does not exist this is just an empty object, so a
// missing logo never breaks the build.
const logoFiles = import.meta.glob<string>("../assets/logo.{png,jpg,jpeg}", {
    eager: true,
    query: "?url",
    import: "default"
});

/** For showing the logo on screen; `undefined` when there is no logo file. */
export const logoUrl: string | undefined = Object.values(logoFiles)[0];

let logoPromise: Promise<Logo | null> | null = null;

/** Loads the logo once and keeps it. Resolves to `null` when there is no logo. */
function getLogo(): Promise<Logo | null> {
    logoPromise ??= loadLogo();
    return logoPromise;
}

async function loadLogo(): Promise<Logo | null> {
    const url = Object.values(logoFiles)[0];
    if (!url) return null;
    
    try {
        const blob = await (await fetch(url)).blob();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const { width, height } = await imageSize(blob);
        return { bytes, format: bytes[0] === 0x89 ? "PNG" : "JPEG", ratio: height / width };
    } catch (err) {
        // A problem with the logo must never stop a sale from being printed.
        console.error("Receipt logo could not be loaded:", err);
        return null;
    }
}

function imageSize(blob: Blob): Promise<{ width: number, height: number }> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.onload = () => {
            URL.revokeObjectURL(url);
            resolve({ width: image.naturalWidth, height: image.naturalHeight });
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("The logo image could not be read."));
        };
        image.src = url;
    });
}

// ---------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------

/** 1209.6 -> "1,209.60" */
export const num = (value: Decimal): string => {
    const [whole, cents] = value.toFixed(2).split(".");
    return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
};
const rs = (value: Decimal): string => `Rs. ${num(value)}`;

/** "2026-12-10" -> "10-12-2026" */
export const dayMonthYear = (isoDate: string): string => isoDate.split("-").reverse().join("-");

/** 30 -> "30.00", 0.125 -> "0.125" (always at least 2 decimals, at most 4). */
export const quantityText = (value: Decimal): string =>
    value.decimalPlaces() > 2 ? value.toDecimalPlaces(4).toFixed() : value.toFixed(2);

/**
 * Draws the whole receipt onto `doc`, starting at the top.
 *
 * @returns The y position (mm) just below the last line, so the caller can size the page.
 */
export function drawReceipt(doc: jsPDF, orderInfo: OrderInfo, order: Order, paid: string | null, change: string, logo: Logo | null): number {
    const subtotal = new Decimal(order.total_amount);
    const discount = new Decimal(order.discount);
    const payable = subtotal.minus(discount);
    
    let y = M + 2;
    
    const font = (size: number, bold = false) => {
        doc.setFont("courier", bold ? "bold" : "normal");
        doc.setFontSize(size);
    };
    
    /** Centered text, wrapped to the page width. */
    const centered = (text: string, size = FONT, bold = false) => {
        font(size, bold);
        for (const line of doc.splitTextToSize(text, INNER_W) as string[]) {
            doc.text(line, W / 2, y, { align: "center" });
            y += LINE * size / FONT;
        }
        font(FONT);
    };
    
    /** `label` on the left, `value` on the right. A long value wraps onto extra right-aligned lines. */
    const field = (label: string, value: string, bold = false) => {
        font(FONT, bold);
        const room = INNER_W - doc.getTextWidth(label) - 2;
        const lines = doc.splitTextToSize(value || "-", room) as string[];
        doc.text(label, M, y);
        for (const line of lines) {
            doc.text(line, W - M, y, { align: "right" });
            y += LINE;
        }
        font(FONT);
    };
    
    const rule = () => {
        doc.setLineDashPattern([0.5, 0.5], 0);
        doc.line(M, y - 2.6, W - M, y - 2.6);
        doc.setLineDashPattern([], 0);
        y += LINE * 0.4;
    };
    
    font(FONT);
    
    // --- Shop header ---
    if (logo) {
        const width = Math.min(LOGO_MAX_W, LOGO_MAX_H / logo.ratio);
        const height = width * logo.ratio;
        doc.addImage(logo.bytes, logo.format, (W - width) / 2, M, width, height);
        y = M + height + 5;
    }
    // When the logo already shows the shop name, printing it again would just repeat it.
    if (!logo || SHOP.nameWithLogo) centered(SHOP.name, 11, true);
    centered(SHOP.address);
    centered(SHOP.phone);
    if (SHOP.website) centered(SHOP.website);
    y += 1;
    centered("Invoice", 10, true);
    rule();
    
    // --- Invoice details ---
    field("Invoice No.", String(orderInfo.order_id));
    field("Date", `${dayMonthYear(orderInfo.order_date)} ${orderInfo.order_time.slice(0, 5)}`);
    field("Cashier", orderInfo.cashier);
    field("Customer", order.customer_name ?? "Walk-In Customer");
    field("Mobile", order.customer_mobile ?? "-");
    rule();
    
    // --- Item table ---
    font(FONT, true);
    doc.text("# PDT", M, y);
    doc.text("QTY", COL_QTY, y, { align: "right" });
    doc.text("UP", COL_UP, y, { align: "right" });
    doc.text("SUB", COL_SUB, y, { align: "right" });
    y += LINE;
    font(FONT);
    rule();
    
    order.items.forEach((item, index) => {
        const quantity = new Decimal(item.bought_quantity);
        const price = new Decimal(item.unit_price);
        const name = `${index + 1} ${item.name.replace(/\s+/g, " ").trim()}`;
        
        for (const line of doc.splitTextToSize(name, INNER_W) as string[]) {
            doc.text(line, M, y);
            y += LINE;
        }
        doc.text(quantityText(quantity), COL_QTY, y, { align: "right" });
        doc.text(num(price), COL_UP, y, { align: "right" });
        doc.text(num(quantity.times(price)), COL_SUB, y, { align: "right" });
        y += LINE;
    });
    rule();
    
    // --- Totals ---
    field("Subtotal:", rs(subtotal));
    if (discount.gt(0)) {
        const percent = subtotal.gt(0) ? discount.div(subtotal).times(100).toFixed(2) : "0.00";
        field(`Discount (${percent}%):`, `(-) ${rs(discount)}`);
    }
    field("Total:", rs(payable), true);
    
    const method = PAYMENT_LABEL[order.payment_method] ?? order.payment_method;
    if (paid === null) {
        // Sales made before the amount paid was stored: don't print a figure we don't know.
        field("Payment:", method);
    } else {
        const amountPaid = new Decimal(paid);
        field(`${method} (${dayMonthYear(orderInfo.order_date)}):`, rs(amountPaid));
        field("Total paid:", rs(amountPaid));
        if (order.payment_method === "cash") field("Change:", rs(new Decimal(change)));
    }
    rule();
    
    centered(SHOP.footer, FONT, true);
    
    return y;
}

/**
 * Generates an 80mm thermal receipt PDF as a raw byte array.
 *
 * @param orderInfo - Order number, date, time and cashier returned by `add_order`.
 * @param orderDetails - The order that was saved: items, discount, payment method, customer details.
 * @param paid - Formatted decimal string of the amount tendered by the customer.
 * @param change - Formatted decimal string of the change returned to the customer.
 * @returns Raw PDF file bytes ready to be written to disk or sent to a printer.
 */
export async function makeReceipts(orderInfo: OrderInfo, orderDetails: Order, paid: string | null, change: string): Promise<Uint8Array<ArrayBuffer>> {
    const logo = await getLogo();
    
    // Pass 1: draw on a very tall page just to learn how tall the receipt is.
    const probe = new jsPDF({ unit: "mm", format: [W, 2000] });
    const bottom = drawReceipt(probe, orderInfo, orderDetails, paid, change, logo);
    
    // Pass 2: draw again on a page of exactly that height.
    const doc = new jsPDF({ unit: "mm", format: [W, Math.max(bottom + M, W + 1)] });
    drawReceipt(doc, orderInfo, orderDetails, paid, change, logo);
    
    return new Uint8Array(doc.output("arraybuffer"));
}

/**
 * Persists a generated receipt PDF to the user's local Documents directory.
 *
 * Creates the `receipts/` subdirectory if it does not already exist and writes the file
 * to `<Documents>/receipts/receipt-<orderId>.pdf` (overwriting if an identical ID exists).
 *
 * @param bytes - Raw PDF byte buffer produced by {@link makeReceipts}.
 * @param orderId - Unique order ID used to name the output PDF file.
 * @throws Rejects if Tauri's `fs` plugin lacks permission or encounters a disk I/O error.
 */
export async function saveReceipt(bytes: Uint8Array, orderId: number, suffix = ""): Promise<string> {
    await mkdir("receipts", { baseDir: BaseDirectory.Document, recursive: true });
    const path = `receipts/receipt-${orderId}${suffix}.pdf`;
    await writeFile(path, bytes, { baseDir: BaseDirectory.Document });
    return path;
}