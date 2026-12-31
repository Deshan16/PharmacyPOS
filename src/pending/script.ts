/** Orders that still owe money: type the amount received and how it was paid. */

import { invoke } from "@tauri-apps/api/core";
import Decimal from "decimal.js";
import { requireUser } from "../auth";
import { calculateDiscount, DiscountType } from "../billing/checkout/calc";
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

const rows = mustGet<HTMLTableSectionElement>("#rows");

function row(order: PendingOrder): HTMLTableRowElement {
    const tr = document.createElement("tr");
    const owed = new Decimal(order.payable).minus(order.paid);
    const texts = [`#${order.order_id}`, order.order_date, order.customer_name ?? "-",
        order.customer_mobile ?? "-", formatMoney(new Decimal(order.payable)),
        formatMoney(new Decimal(order.paid)), formatMoney(owed)];
    for (const text of texts) tr.insertCell().textContent = text;

    // Starts with the full amount owed; type less for a part payment.
    const amount = document.createElement("input");
    amount.type = "text";
    amount.value = owed.toFixed(2);
    amount.addEventListener("input", () => inputFilter(amount));
    tr.insertCell().append(amount);

    const method = document.createElement("select");
    method.add(new Option("Cash", "cash"));
    method.add(new Option("Card", "card"));
    method.add(new Option("QR Payment", "qr"));
    method.add(new Option("Online Payment", "online"));
    tr.insertCell().append(method);

    const discountType = document.createElement("select");
    discountType.add(new Option("Rs.", "amount"));
    discountType.add(new Option("%", "percent"));
    const discount = document.createElement("input");
    discount.type = "text";
    discount.placeholder = "0.00";
    tr.insertCell().append(discountType, discount);

    // In rupees. A percentage is of the whole bill (as at checkout), not of what is still owed.
    // Only a bill with no discount yet can get one, so `payable` is the whole bill here.
    const discountValue = (): Decimal =>
        calculateDiscount(new Decimal(order.payable), discountType.value as DiscountType, discount.value);

    // With a discount the rest must be paid in full, so the amount is filled in and locked.
    const update = (): void => {
        const allowed = order.discount_methods.includes(method.value);
        discount.disabled = !allowed;
        discountType.disabled = !allowed;
        if (!allowed) discount.value = "";

        const off = discountValue();
        const wasLocked = amount.readOnly;
        amount.readOnly = off.gt(0);
        if (off.gt(0)) amount.value = Decimal.max(owed.minus(off), 0).toFixed(2);
        else if (wasLocked) amount.value = owed.toFixed(2);
    };
    method.addEventListener("change", update);
    discountType.addEventListener("change", update);
    discount.addEventListener("input", () => {
        inputFilter(discount);
        update();
    });
    update();

    // Two clicks, so a payment is not saved by accident.
    const button = document.createElement("button");
    button.className = "btn btn_primary";
    button.textContent = "Receive";
    button.addEventListener("click", async () => {
        if (button.textContent === "Receive") {
            button.textContent = "Confirm";
            return;
        }
        button.disabled = true;
        try {
            await invoke("add_order_payment", { orderId: order.order_id, amount: amount.value, paymentMethod: method.value, discount: discountValue().toFixed(2) });
        } catch (err) {
            alert(err);
        }
        await load();
    });
    tr.insertCell().append(button);
    return tr;
}

async function load(): Promise<void> {
    try {
        const orders = await invoke<PendingOrder[]>("list_pending_orders");
        rows.replaceChildren(...orders.map(row));
    } catch (err) {
        alert(err);
    }
}

await requireUser();
mustGet<HTMLButtonElement>("#refresh").addEventListener("click", load);
window.addEventListener("focus", load);
await load();
