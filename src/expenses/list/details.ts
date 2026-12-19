/** The panel that opens under an expense row. */

import { element } from "../dom";
import { formatIsoDay } from "../format";
import type { ExpenseRow } from "../types";
import { renderChecks } from "./checks_table";

function detailItem(list: HTMLElement, label: string, value: string | null): void {
    const item = element("div", "detail_item");
    item.appendChild(element("span", "detail_label", label));
    item.appendChild(element("span", value ? "detail_value" : "detail_value muted_cell", value ?? "—"));
    list.appendChild(item);
}

export function buildDetails(expense: ExpenseRow, onChange: () => Promise<void>): HTMLElement {
    const box = element("div", "detail_box");

    const list = element("div", "detail_list");
    detailItem(list, "Paid by", expense.payment_method === "CHECK" ? "Cheque" : "Cash");
    if (expense.cash_pay_date) {
        detailItem(list, "Pay on", formatIsoDay(expense.cash_pay_date));
        detailItem(list, "Paid on", expense.cash_paid_date ? formatIsoDay(expense.cash_paid_date) : "Not paid yet");
    }
    detailItem(list, "Company", expense.company);
    detailItem(list, "Credit period", expense.credit_period_days === null ? null : `${expense.credit_period_days} day${expense.credit_period_days === 1 ? "" : "s"}`);
    detailItem(list, "Recorded", `${formatIsoDay(expense.exp_date)}, ${expense.exp_time}${expense.added_by ? ` by ${expense.added_by}` : ""}`);
    box.appendChild(list);

    if (expense.note) {
        const note = element("div", "detail_item detail_note");
        note.appendChild(element("span", "detail_label", "Note"));
        note.appendChild(element("span", "detail_value", expense.note));
        box.appendChild(note);
    }

    if (expense.payment_method === "CHECK") {
        const checksBox = element("div", "checks_box");
        box.appendChild(checksBox);
        renderChecks(checksBox, expense, onChange);
    }
    return box;
}
