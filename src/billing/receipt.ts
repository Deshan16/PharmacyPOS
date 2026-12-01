/**
 * @fileoverview Thermal POS receipt PDF generation and local filesystem persistence.
 *
 * Uses a two-pass rendering strategy with `jsPDF` to calculate exact dynamic paper height
 * for 80mm thermal rolls before generating the final PDF binary.
 */

import jsPDF from "jspdf";
import Decimal from "decimal.js";
import { BaseDirectory, mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { Order, OrderInfo } from "./cart";

const SHOP = { 
    name: "SHOP NAME", 
    address: "Address line", 
    phone: "000 000 0000" 
};

/** Standard 80mm thermal receipt paper width in millimeters. */
const W = 80;
/** Horizontal and vertical page margin in millimeters. */
const M = 4;
/** Vertical line height step in millimeters for 8pt Courier text. */
const LINE = 4.2;
const FONT = 8;

const rs = (value: string | Decimal)=> `Rs. ${value}`;

/**
 * Generates an 80mm thermal receipt PDF as a raw byte array.
 *
 * Performs a dry-run text wrap pass using a temporary `jsPDF` instance to compute the exact
 * dynamic page height required for wrapped item names, preventing page breaks or clipping.
 *
 * @param orderInfo - Server-generated order ID and timestamps returned from checkout.
 * @param orderDetails - Complete order payload containing line items, totals, and payment method.
 * @param paid - Formatted decimal string of the amount tendered by the customer.
 * @param change - Formatted decimal string of the change returned to the customer.
 * @returns Raw PDF file bytes ready to be written to disk or sent to a printer.
 */
export function makeReceipts(orderInfo: OrderInfo, orderDetails: Order, paid: string, change: string): Uint8Array<ArrayBuffer> {
    const innerW = W - 2 * M;
    const discount = new Decimal(orderDetails.discount);
    const hasDiscount = discount.gt(0);
    const payable = new Decimal(orderDetails.total_amount).minus(discount);

    // First pass: measure wrapped line counts for item names to determine exact dynamic height.
    const probe = new jsPDF({ unit: "mm", format: [W, 100] });
    probe.setFont("courier");
    probe.setFontSize(FONT);
    const rows = orderDetails.items.map((item) => ({
        nameLines: probe.splitTextToSize(item.name, innerW) as string[],
        quantity: item.bought_quantity,
        price: item.unit_price
    }));

    // 16 fixed header/footer lines + dynamic item name lines + 1 qty/price line per item.
    const itemLines  = rows.reduce((n, r) => n + r.nameLines.length + 1, 0);
    const height = (16 + (hasDiscount ? 2 : 0) + itemLines) * LINE + 2 * M;

    // Second pass: render the final receipt with the exact calculated page height.
    const doc = new jsPDF({ unit: "mm", format: [W, height] });
    doc.setFont("courier", "normal");
    doc.setFontSize(FONT);
    let y = M + 2;
    
    const center = (t: string, bold = false) => {
        doc.setFont("courier", bold ? "bold" : "normal");
        doc.text(t, W / 2, y, { align: "center" });
        doc.setFont("courier", "normal");
        y += LINE;
    };
    
    const leftRight = (l: string, r: string, bold = false) => {
        doc.setFont("courier", bold ? "bold" : "normal");
        doc.text(l, M, y);
        doc.text(r, W - M, y, { align: "right" });
        doc.setFont("courier", "normal");
        y += LINE;
    };
    
    const rule = () => {
        doc.line(M, y - 1, W - M, y - 1);
        y += LINE;
    };
    
    
    center(SHOP.name);
    center(SHOP.address);
    center(SHOP.phone);
    rule();
    leftRight("Bill #", String(orderInfo.order_id));
    leftRight(orderInfo.order_date, orderInfo.order_time);
    rule();
    
    for (const row of rows) {
        for (const line of row.nameLines) {
            doc.text(line, M, y);
            y += LINE;
        }
        leftRight(`${row.quantity} x ${row.price}`, Decimal(row.quantity).times(Decimal(row.price)).toFixed(2));
    }
    
    rule();
    if (hasDiscount) {
        leftRight("Subtotal", rs(orderDetails.total_amount));
        leftRight("Discount", `-${rs(discount.toFixed(2))}`);
    }
    leftRight("TOTAL", rs(payable.toFixed(2)), true);
    leftRight("Payment", orderDetails.payment_method);
    leftRight("Paid", rs(paid));
    leftRight("Change", rs(change));
    rule();
    center("Thank you!");
    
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
export async function saveReceipt(bytes: Uint8Array, orderId: number): Promise<void> {
    await mkdir("receipts", { baseDir: BaseDirectory.Document, recursive: true });
    await writeFile(`receipts/receipt-${orderId}.pdf`, bytes, {baseDir: BaseDirectory.Document});
}