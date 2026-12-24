/** Refund a whole order, paid or pending, within 24 hours of the sale. Stock goes back to its batches. */

import { invoke } from "@tauri-apps/api/core";
import Decimal from "decimal.js";
import { requireUser } from "../auth";
import { formatMoney, formatQuantity, mustGet } from "../utilities";

interface RefundItem {
    name: string;
    bought_quantity: string;
    unit_price: string;
}

interface RefundableOrder {
    order_id: number;
    order_date: string;
    order_time: string;
    order_status: "completed" | "pending";
    customer_name: string | null;
    customer_mobile: string | null;
    payable: string;
    paid: string;
    minutes_left: number;
    items: RefundItem[];
}

interface RefundResult {
    order_id: number;
    refunded: string;
}

const list = mustGet<HTMLDivElement>("#refund_list");
const search = mustGet<HTMLInputElement>("#search_text");
const card = mustGet<HTMLElement>("#refund_card");
const noSelection = mustGet<HTMLParagraphElement>("#no_selection");
const refundButton = mustGet<HTMLButtonElement>("#refund_btn");
const status = mustGet<HTMLSpanElement>("#refund_status");
const reason = mustGet<HTMLInputElement>("#reason");

let orders: RefundableOrder[] = [];
let selectedId: number | null = null;

function el(tag: string, text = "", className = ""): HTMLElement {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
}

/** `5h 20m left`, or `40m left` in the last hour. */
function timeLeft(minutes: number): string {
    if (minutes <= 0) return "Time is up";
    const hours = Math.floor(minutes / 60);
    return hours > 0 ? `${hours}h ${minutes % 60}m left` : `${minutes}m left`;
}

function statusLabel(order: RefundableOrder): string {
    return order.order_status === "pending" ? "Pending" : "Completed";
}

function setStatus(text: string, done = false): void {
    status.textContent = text;
    status.className = done ? "done" : "";
}

function resetRefundButton(): void {
    refundButton.textContent = "Refund order";
}

function renderList(): void {
    const query = search.value.trim().toLowerCase();
    const shown = orders.filter((o) =>
        `${o.order_id} ${o.customer_name ?? ""} ${o.customer_mobile ?? ""}`.toLowerCase().includes(query));

    list.replaceChildren();
    for (const o of shown) {
        const row = el("button", "", "refund_row");
        row.setAttribute("aria-current", String(o.order_id === selectedId));
        row.append(
            el("strong", `#${o.order_id}`),
            el("strong", formatMoney(new Decimal(o.payable))),
            el("small", `${o.customer_name ?? "Walk-In Customer"} · ${statusLabel(o)}`),
            el("small", `${o.order_time.slice(0, 5)} · ${timeLeft(o.minutes_left)}`, o.minutes_left < 60 ? "closing" : ""),
        );
        row.addEventListener("click", () => {
            selectedId = o.order_id;
            reason.value = "";
            resetRefundButton();
            setStatus("");
            renderList();
            renderCard();
        });
        list.append(row);
    }
    if (!shown.length) {
        list.append(el("p", orders.length ? "No order matches your search." : "No orders in the last 24 hours.", "empty"));
    }
}

function renderCard(): void {
    const order = orders.find((o) => o.order_id === selectedId);
    card.hidden = !order;
    noSelection.hidden = !!order;
    refundButton.disabled = !order || order.minutes_left <= 0;
    if (!order) return;

    const payable = new Decimal(order.payable);
    const paid = new Decimal(order.paid);

    mustGet<HTMLElement>("#card_title").textContent = `Order #${order.order_id}`;
    mustGet<HTMLElement>("#card_sub").textContent =
        `${order.order_date} ${order.order_time.slice(0, 5)} · ${order.customer_name ?? "Walk-In Customer"}` +
        `${order.customer_mobile ? ` · ${order.customer_mobile}` : ""} · ${timeLeft(order.minutes_left)}`;

    const chip = mustGet<HTMLElement>("#card_status");
    chip.textContent = statusLabel(order);
    chip.className = `chip ${order.order_status}`;

    mustGet<HTMLTableSectionElement>("#card_items").replaceChildren(...order.items.map((item) => {
        const tr = document.createElement("tr");
        const quantity = new Decimal(item.bought_quantity);
        const price = new Decimal(item.unit_price);
        tr.insertCell().textContent = item.name;
        tr.insertCell().textContent = formatQuantity(quantity);
        tr.insertCell().textContent = formatMoney(price);
        tr.insertCell().textContent = formatMoney(price.times(quantity));
        for (const cell of Array.from(tr.cells).slice(1)) cell.className = "num";
        return tr;
    }));

    mustGet<HTMLElement>("#card_payable").textContent = formatMoney(payable);
    mustGet<HTMLElement>("#card_paid").textContent = formatMoney(paid);
    mustGet<HTMLElement>("#card_refund").textContent = formatMoney(paid);

    const owed = payable.minus(paid);
    mustGet<HTMLElement>("#card_hint").textContent = order.order_status === "pending"
        ? `The unpaid ${formatMoney(owed)} is cancelled. The items go back into stock.`
        : "The items go back into stock.";
}

async function load(): Promise<void> {
    try {
        orders = await invoke<RefundableOrder[]>("list_refundable_orders");
        if (!orders.some((o) => o.order_id === selectedId)) selectedId = null;
        renderList();
        renderCard();
    } catch (err) {
        alert(err);
    }
}

refundButton.addEventListener("click", async () => {
    if (selectedId === null) return;
    // Two clicks, so a refund is not given by accident.
    if (refundButton.textContent === "Refund order") {
        refundButton.textContent = "Confirm refund";
        return;
    }
    refundButton.disabled = true;
    try {
        const result = await invoke<RefundResult>("refund_order", {
            orderId: selectedId,
            reason: reason.value.trim() || null,
        });
        selectedId = null;
        reason.value = "";
        await load();
        setStatus(`Order #${result.order_id} refunded. Give the customer ${formatMoney(new Decimal(result.refunded))}.`, true);
    } catch (err) {
        alert(err);
        await load();
    }
    resetRefundButton();
});

await requireUser();
search.addEventListener("input", renderList);
mustGet<HTMLButtonElement>("#refresh").addEventListener("click", load);
window.addEventListener("focus", load);
setInterval(() => void load(), 60_000); // orders drop off the list when their 24 hours are over
await load();
