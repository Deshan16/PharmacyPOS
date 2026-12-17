/** Check expenses with money still to allocate. */

import Decimal from "decimal.js";
import { formatMoney, mustGet } from "../../utilities";
import { unallocated } from "../calc";
import { textCell } from "../dom";
import { formatIsoDay } from "../format";
import type { ExpenseRow } from "../types";
import { addCheckControl } from "./add_check";

const unallocCard = mustGet<HTMLElement>("#unalloc_card");
const unallocBody = mustGet<HTMLTableSectionElement>("#unalloc_body");
const unallocTotal = mustGet<HTMLElement>("#unalloc_total");

export function renderUnallocated(expenses: ExpenseRow[], onChange: () => Promise<void>): void {
    unallocCard.hidden = expenses.length === 0;
    unallocTotal.textContent = `${formatMoney(expenses.reduce((sum, e) => sum.plus(unallocated(e)), new Decimal(0)))} left`;
    unallocBody.innerHTML = "";
    for (const expense of expenses) {
        const row = unallocBody.insertRow();
        textCell(row, formatIsoDay(expense.exp_date), "check_date");
        textCell(row, expense.name);
        textCell(row, expense.company);
        textCell(row, formatMoney(new Decimal(expense.price)), "num");
        textCell(row, formatMoney(unallocated(expense)), "num");
        const actions = row.insertCell();
        actions.className = "check_actions";
        actions.appendChild(addCheckControl(expense, onChange));
    }
}
