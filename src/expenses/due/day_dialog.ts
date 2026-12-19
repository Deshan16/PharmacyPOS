/** The popup with every cheque due on one day. */

import Decimal from "decimal.js";
import { formatMoney, mustGet } from "../../utilities";
import { element, textCell } from "../dom";
import { formatIsoDay } from "../format";
import type { DueCheck } from "../types";
import { chequeCount, sumOf } from "./calendar";

const dialog = mustGet<HTMLDialogElement>("#due_dialog");
const title = mustGet<HTMLElement>("#due_title");
const summary = mustGet<HTMLElement>("#due_summary");
const body = mustGet<HTMLTableSectionElement>("#due_body");

function issuedCell(row: HTMLTableRowElement, check: DueCheck): void {
    const cell = row.insertCell();
    if (check.handed_over_date) {
        cell.append(
            element("span", "pill pill_done", "Issued"),
            element("span", "check_date", ` ${formatIsoDay(check.handed_over_date)}`),
        );
    } else {
        cell.appendChild(element("span", "pill pill_pending", "Not issued"));
    }
}

export function showDueDay(day: string, checks: DueCheck[]): void {
    title.textContent = `Cheques due on ${formatIsoDay(day)}`;
    summary.textContent = `${chequeCount(checks.length)}, ${formatMoney(sumOf(checks))} in total`;

    body.innerHTML = "";
    for (const check of checks) {
        const row = body.insertRow();
        textCell(row, check.check_number);
        textCell(row, check.company);
        textCell(row, check.name);
        textCell(row, check.invoice_number);
        textCell(row, formatMoney(new Decimal(check.amount)), "num");
        textCell(row, check.issued_date ? formatIsoDay(check.issued_date) : null, "check_date");
        issuedCell(row, check);
    }
    dialog.showModal();
}

export function initDueDialog(): void {
    mustGet<HTMLButtonElement>("#due_close").addEventListener("click", () => dialog.close());
    // A click on the dark area around the card closes it too.
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
    });
}
