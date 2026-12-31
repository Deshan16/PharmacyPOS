/** Orders that still owe money: type the amount received and how it was paid. */

import { invoke } from "@tauri-apps/api/core";
import Decimal from "decimal.js";
import { requireUser } from "../auth";
import { calculateDiscount, DiscountType } from "../billing/checkout/calc";
import { saveStoredReceipt, type StoredReceipt } from "../billing/receipt";
import { formatMoney, inputFilter, mustGet } from "../utilities";

interface PendingOrder {
    order_id: number;
    order_date: string;
    customer_name: string | null;
    customer_mobile: string | null;
    payable: string;
    paid: string;
    /** Payment methods that may add a discount when they settle the bill. */
    discount_methods: string[];
}

const rows = mustGet<HTMLDivElement>("#rows");
const empty = mustGet<HTMLParagraphElement>("#empty");
const count = mustGet<HTMLSpanElement>("#count");
const pageMessage = mustGet<HTMLParagraphElement>("#page_msg");

/** What is on screen, so a reload with nothing new does not wipe what the cashier typed. */
let shown = "";

function box(className: string, ...children: (Node | string)[]): HTMLDivElement {
    const div = document.createElement("div");
    div.className = className;
    div.append(...children);
    return div;
}

function textInput(label: string): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.setAttribute("aria-label", label);
    return input;
}

function select(label: string, options: [string, string][]): HTMLSelectElement {
    const element = document.createElement("select");
    element.setAttribute("aria-label", label);
    for (const [value, text] of options) element.add(new Option(text, value));
    return element;
}

function row(order: PendingOrder): HTMLDivElement {
    const owed = new Decimal(order.payable).minus(order.paid);

    const who = box("who",
        box("who_name", order.customer_name ?? "Unnamed customer"),
        box("sub", [`#${order.order_id}`, order.order_date, order.customer_mobile].filter(Boolean).join(", ")));
    const balance = box("money",
        box("owed", formatMoney(owed)),
        box("sub", `${formatMoney(new Decimal(order.paid))} of ${formatMoney(new Decimal(order.payable))} paid`));

    // Starts with the full amount owed; type less for a part payment.
    const amount = textInput("Amount received");
    amount.value = owed.toFixed(2);

    const method = select("Paid by",
        [["cash", "Cash"], ["card", "Card"], ["qr", "QR payment"], ["online", "Online payment"]]);
    const discountType = select("Discount type", [["amount", "Rs."], ["percent", "%"]]);
    const discount = textInput("Discount");
    discount.placeholder = "0.00";
    const discountBox = box("discount", discountType, discount);

    // In rupees. A percentage is of the whole bill (as at checkout), not of what is still owed.
    // Only a bill with no discount yet can get one, so `payable` is the whole bill here.
    const discountValue = (): Decimal =>
        calculateDiscount(new Decimal(order.payable), discountType.value as DiscountType, discount.value);

    // Two clicks, so a payment is not saved by accident.
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn_primary";
    let confirming = false;
    const setConfirming = (value: boolean): void => {
        confirming = value;
        button.textContent = value ? "Confirm" : "Receive";
    };

    // With a discount the rest must be paid in full, so the amount is filled in and locked.
    const update = (): void => {
        const allowed = order.discount_methods.includes(method.value);
        discountBox.classList.toggle("unavailable", !allowed);
        if (!allowed) discount.value = "";

        const off = discountValue();
        const wasLocked = amount.readOnly;
        amount.readOnly = off.gt(0);
        if (off.gt(0)) amount.value = Decimal.max(owed.minus(off), 0).toFixed(2);
        else if (wasLocked) amount.value = owed.toFixed(2);

        setConfirming(false); // anything changed must be confirmed again
        button.disabled = !(Number(amount.value) > 0);
    };
    method.addEventListener("change", update);
    discountType.addEventListener("change", update);
    for (const input of [amount, discount]) {
        input.addEventListener("input", () => {
            inputFilter(input);
            update();
        });
    }
    update();

    button.addEventListener("click", async () => {
        if (!confirming) {
            setConfirming(true);
            return;
        }
        button.disabled = true;
        pageMessage.hidden = true;
        try {
            const receipt = await invoke<StoredReceipt | null>("add_order_payment", { orderId: order.order_id, amount: amount.value, paymentMethod: method.value, discount: discountValue().toFixed(2) });
            await issueReceipt(order.order_id, receipt);
        } catch (err) {
            showError(err);
        }
        shown = ""; // always redraw after a payment attempt
        await load();
    });

    return box("pending_row", who, balance, amount, method, discountBox, button);
}

/** Writes the receipt for a payment that is already saved; each payment keeps its own file. */
async function issueReceipt(orderId: number, receipt: StoredReceipt | null): Promise<void> {
    try {
        if (!receipt) throw new Error("the order could not be read back");
        const path = await saveStoredReceipt(receipt, `-payment-${receipt.payments.length}`);
        showMessage(`Payment saved. Receipt saved to Documents/${path}`, false);
    } catch (err) {
        showError(`The payment for order #${orderId} was saved, so do not take it again. Its receipt could not be written: ${err}`);
    }
}

function showError(err: unknown): void {
    showMessage(String(err), true);
}

function showMessage(text: string, isError: boolean): void {
    pageMessage.classList.toggle("error", isError);
    pageMessage.textContent = text;
    pageMessage.hidden = false;
}

async function load(): Promise<void> {
    try {
        const orders = await invoke<PendingOrder[]>("list_pending_orders");
        const data = JSON.stringify(orders);
        if (data === shown) return;
        shown = data;
        rows.replaceChildren(...orders.map(row));
        empty.hidden = orders.length > 0;
        count.hidden = orders.length === 0;
        count.textContent = String(orders.length);
    } catch (err) {
        showError(err);
    }
}

await requireUser();
mustGet<HTMLButtonElement>("#refresh").addEventListener("click", () => {
    pageMessage.hidden = true;
    shown = "";
    void load();
});
window.addEventListener("focus", load);
await load();
