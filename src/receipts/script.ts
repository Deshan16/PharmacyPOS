/** Today's and yesterday's sales: pick one to see its receipt and print it again. */

import { invoke } from "@tauri-apps/api/core";
import Decimal from "decimal.js";
import { requireUser } from "../auth";
import type { Order, OrderInfo, OrderItem } from "../billing/cart";
import { dayMonthYear, logoUrl, makeReceipts, num, PAYMENT_LABEL, quantityText, saveReceipt } from "../billing/receipt";
import { SHOP } from "../billing/shop";
import { formatMoney, mustGet } from "../utilities";

interface Receipt extends OrderInfo {
    total_amount: string;
    discount: string;
    amount_paid: string | null;
    payment_method: string;
    customer_name: string | null;
    customer_mobile: string | null;
    items: Omit<OrderItem, "batch_id">[];
}

const list = mustGet<HTMLDivElement>("#receipt_list");
const search = mustGet<HTMLInputElement>("#search_text");
const paper = mustGet<HTMLElement>("#paper");
const noSelection = mustGet<HTMLParagraphElement>("#no_selection");
const printButton = mustGet<HTMLButtonElement>("#print");
const status = mustGet<HTMLSpanElement>("#print_status");

let receipts: Receipt[] = [];
let today = "";
let selectedId: number | null = null;

const payable = (r: Receipt) => new Decimal(r.total_amount).minus(r.discount);

/** What was handed over. Card and QR are always exact; old cash sales are unknown (`null`). */
const paidFor = (r: Receipt): Decimal | null =>
    r.amount_paid !== null ? new Decimal(r.amount_paid)
        : r.payment_method === "cash" ? null : payable(r);

function el(tag: string, text = "", className = ""): HTMLElement {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
}

function renderList(): void {
    const query = search.value.trim().toLowerCase();
    const shown = receipts.filter((r) =>
        `${r.order_id} ${r.customer_name ?? ""} ${r.customer_mobile ?? ""}`.toLowerCase().includes(query));
    
    list.replaceChildren();
    let day = "";
    for (const r of shown) {
        if (r.order_date !== day) {
            day = r.order_date;
            list.append(el("h2", `${day === today ? "Today" : "Yesterday"}, ${dayMonthYear(day)}`));
        }
        const row = el("button", "", "receipt_row");
        row.setAttribute("aria-current", String(r.order_id === selectedId));
        row.append(
            el("strong", `#${r.order_id}`),
            el("strong", formatMoney(payable(r))),
            el("small", r.customer_name ?? "Walk-In Customer"),
            el("small", r.order_time.slice(0, 5)),
        );
        row.addEventListener("click", () => {
            selectedId = r.order_id;
            status.textContent = "";
            renderList();
            renderPaper();
        });
        list.append(row);
    }
    if (!shown.length) {
        list.append(el("p", receipts.length ? "No sale matches your search." : "No sales today or yesterday.", "empty"));
    }
}

/** Mirrors `drawReceipt` in billing/receipt.ts. Change both together. */
function renderPaper(): void {
    const r = receipts.find((receipt) => receipt.order_id === selectedId);
    paper.hidden = !r;
    noSelection.hidden = !!r;
    printButton.disabled = !r;
    paper.replaceChildren();
    if (!r) return;
    
    const add = (text: string, className = "center") => paper.append(el("div", text, className));
    const rule = () => paper.append(el("hr"));
    const field = (label: string, value: string, className = "") => {
        const line = el("div", "", `line ${className}`);
        line.append(el("span", label), el("span", value));
        paper.append(line);
    };
    const columns = (cells: string[], className = "") => {
        const line = el("div", "", `cols ${className}`);
        line.append(...cells.map((cell) => el("span", cell)));
        paper.append(line);
    };
    const rs = (value: Decimal) => `Rs. ${num(value)}`;
    
    if (logoUrl) {
        const logo = document.createElement("img");
        logo.src = logoUrl;
        logo.alt = SHOP.name;
        paper.append(logo);
    }
    if (!logoUrl || SHOP.nameWithLogo) add(SHOP.name, "center big");
    [SHOP.address, SHOP.phone, SHOP.website].filter(Boolean).forEach((text) => add(text));
    add("Invoice", "center big");
    rule();
    field("Invoice No.", String(r.order_id));
    field("Date", `${dayMonthYear(r.order_date)} ${r.order_time.slice(0, 5)}`);
    field("Cashier", r.cashier);
    field("Customer", r.customer_name ?? "Walk-In Customer");
    field("Mobile", r.customer_mobile ?? "-");
    rule();
    columns(["# PDT", "QTY", "UP", "SUB"], "strong");
    rule();
    r.items.forEach((item, index) => {
        const quantity = new Decimal(item.bought_quantity);
        const price = new Decimal(item.unit_price);
        add(`${index + 1} ${item.name}`, "");
        columns(["", quantityText(quantity), num(price), num(quantity.times(price))]);
    });
    rule();
    
    const subtotal = new Decimal(r.total_amount);
    const discount = new Decimal(r.discount);
    field("Subtotal:", rs(subtotal));
    if (discount.gt(0)) {
        const percent = subtotal.gt(0) ? discount.div(subtotal).times(100).toFixed(2) : "0.00";
        field(`Discount (${percent}%):`, `(-) ${rs(discount)}`);
    }
    field("Total:", rs(payable(r)), "strong");
    
    const method = PAYMENT_LABEL[r.payment_method] ?? r.payment_method;
    const paid = paidFor(r);
    if (paid === null) {
        field("Payment:", method);
    } else {
        field(`${method} (${dayMonthYear(r.order_date)}):`, rs(paid));
        field("Total paid:", rs(paid));
        if (r.payment_method === "cash") field("Change:", rs(paid.minus(payable(r))));
    }
    rule();
    add(SHOP.footer, "center strong");
}

/** For now "printing" means writing the PDF into Documents/receipts, as checkout does. */
async function printSelected(): Promise<void> {
    const r = receipts.find((receipt) => receipt.order_id === selectedId);
    if (!r) return;
    
    printButton.disabled = true;
    try {
        const order: Order = {
            ...r,
            status: "completed",
            amount_paid: r.amount_paid ?? "",
            items: r.items.map((item) => ({ ...item, batch_id: 0 })),
        };
        const paid = paidFor(r);
        const change = paid ? paid.minus(payable(r)).toFixed(2) : "0.00";
        const bytes = await makeReceipts(r, order, paid?.toFixed(2) ?? null, change);
        // An old cash sale has no stored amount: don't overwrite its more complete original.
        const path = await saveReceipt(bytes, r.order_id, paid ? "" : "-copy");
        status.textContent = `Saved to Documents/${path}`;
    } catch (err) {
        status.textContent = "";
        alert(`The receipt could not be written: ${err}`);
    } finally {
        printButton.disabled = false;
    }
}

async function load(): Promise<void> {
    try {
        const result = await invoke<{ today: string, receipts: Receipt[] }>("get_recent_receipts");
        ({ today, receipts } = result);
        renderList();
        renderPaper();
    } catch (err) {
        list.replaceChildren(el("p", String(err), "empty"));
    }
}

await requireUser();

search.addEventListener("input", renderList);
printButton.addEventListener("click", printSelected);
mustGet<HTMLButtonElement>("#refresh").addEventListener("click", load);
// The window stays open while billing continues, so pick up new sales when it is looked at again.
window.addEventListener("focus", load);
await load();
