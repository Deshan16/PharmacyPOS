/** Orders that still owe money: type the amount received and how it was paid. */

import { invoke } from "@tauri-apps/api/core";
import Decimal from "decimal.js";
import { requireUser } from "../auth";
import { formatMoney, inputFilter, mustGet } from "../utilities";

interface PendingOrder {
    order_id: number;
    order_date: string;
    customer_name: string | null;
    customer_mobile: string | null;
    payable: string;
    paid: string;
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
            await invoke("add_order_payment", { orderId: order.order_id, amount: amount.value, paymentMethod: method.value });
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
