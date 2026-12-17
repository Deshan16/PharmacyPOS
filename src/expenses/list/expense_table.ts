/** The day and month tables: one clickable row per expense with its details under it. */

import Decimal from "decimal.js";
import { formatMoney } from "../../utilities";
import { checkProgress, unallocated } from "../calc";
import { element, textCell } from "../dom";
import { formatIsoDay } from "../format";
import type { ExpenseRow } from "../types";
import { buildDetails } from "./details";
import { closeMenu, menuButton } from "./row_menu";

/** Expenses whose details are open. Kept across reloads so an edit does not collapse the row. */
const expandedIds = new Set<number>();

export function forgetExpanded(expId: number): void {
    expandedIds.delete(expId);
}

/** The "Bill type" cell: an arrow that shows the row opens, the name, and the check progress. */
function billTypeCell(row: HTMLTableRowElement, expense: ExpenseRow): void {
    const cell = row.insertCell();
    const line = element("div", "bill_line");
    line.appendChild(element("span", "row_arrow", "›"));
    line.appendChild(element("span", "item_name", expense.name));
    const progress = checkProgress(expense);
    if (expense.cash_pay_date) {
        line.appendChild(expense.cash_paid_date
            ? element("span", "pill pill_done", "Cash paid")
            : element("span", "pill pill_todo", "Cash to pay"));
    }
    for (const label of progress ?? []) line.appendChild(element("span", `pill pill_${label.level}`, label.text));
    const left = unallocated(expense);
    if (left.gt(0)) line.appendChild(element("span", "pill pill_todo", `${formatMoney(left)} to allocate`));
    cell.appendChild(line);
}

/** Both tables list the same columns, so they cannot drift apart. */
function expenseCells(row: HTMLTableRowElement, expense: ExpenseRow): void {
    textCell(row, formatIsoDay(expense.exp_date), "check_date");
    billTypeCell(row, expense);
    textCell(row, expense.invoice_number);

    const priceCell = row.insertCell();
    priceCell.className = "num";
    priceCell.textContent = formatMoney(new Decimal(expense.price));

    const dueOrPay = expense.cash_pay_date ?? expense.due_date;
    textCell(row, dueOrPay ? formatIsoDay(dueOrPay) : null, "check_date");
}

function setExpanded(row: HTMLTableRowElement, detail: HTMLTableRowElement, expId: number, open: boolean): void {
    if (open) expandedIds.add(expId); else expandedIds.delete(expId);
    row.classList.toggle("open", open);
    row.setAttribute("aria-expanded", String(open));
    detail.hidden = !open;
}

/**
 * Fills a table body. Each expense is a clickable row followed by a hidden details row that opens
 * under it and lists the checks.
 */
export function renderExpenseRows(body: HTMLTableSectionElement, expenses: ExpenseRow[], withMenu: boolean, onChange: () => Promise<void>): void {
    closeMenu();
    body.innerHTML = "";
    const columns = withMenu ? 6 : 5;

    expenses.forEach((expense) => {
        const row = body.insertRow();
        row.className = "expense_row";
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        expenseCells(row, expense);
        if (withMenu) row.insertCell().appendChild(menuButton(expense));

        const detail = body.insertRow();
        detail.className = "detail_row";
        const detailCell = detail.insertCell();
        detailCell.colSpan = columns;
        detailCell.appendChild(buildDetails(expense, onChange));

        setExpanded(row, detail, expense.exp_id, expandedIds.has(expense.exp_id));

        row.addEventListener("click", (event: MouseEvent) => {
            if ((event.target as HTMLElement).closest("button")) return;
            setExpanded(row, detail, expense.exp_id, !expandedIds.has(expense.exp_id));
        });
        row.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.target !== row || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            setExpanded(row, detail, expense.exp_id, !expandedIds.has(expense.exp_id));
        });
    });
}