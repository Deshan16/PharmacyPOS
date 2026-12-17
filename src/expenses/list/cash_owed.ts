/** Cash still owed: the card, and the note under a period total. */

import Decimal from "decimal.js";
import { formatMoney, mustGet } from "../../utilities";
import { payCashExpense, rescheduleCashExpense } from "../api";
import { owedSum } from "../calc";
import { element, inlineInput, smallButton, textCell } from "../dom";
import { formatIsoDay, toIso } from "../format";
import type { ExpenseRow } from "../types";

const owedCard = mustGet<HTMLElement>("#owed_card");
const owedBody = mustGet<HTMLTableSectionElement>("#owed_body");
const owedTotal = mustGet<HTMLElement>("#owed_total");
const owedMessage = mustGet<HTMLParagraphElement>("#owed_msg");

/** Says how much of a period's total has not actually been paid yet. */
export function renderOwedNote(note: HTMLElement, expenses: ExpenseRow[]): void {
    const owed = owedSum(expenses);
    note.hidden = owed.isZero();
    note.textContent = `The total includes ${formatMoney(owed)} in cash not paid yet.`;
}

export function renderOwed(expenses: ExpenseRow[], onChange: () => Promise<void>): void {
    owedCard.hidden = expenses.length === 0;
    owedMessage.hidden = true;
    owedTotal.textContent = `${formatMoney(owedSum(expenses))} owed`;
    owedBody.innerHTML = "";

    const today = toIso(new Date());
    for (const expense of expenses) {
        const row = owedBody.insertRow();
        const due = expense.cash_pay_date ?? today;
        const dueCell = textCell(row, formatIsoDay(due), "check_date");
        if (due <= today) dueCell.append(" ", element("span", "pill pill_todo", due < today ? "Overdue" : "Today"));
        textCell(row, expense.name);
        textCell(row, expense.company);
        textCell(row, expense.invoice_number);
        textCell(row, formatMoney(new Decimal(expense.price)), "num");

        const actions = row.insertCell();
        actions.className = "check_actions";

        const showButtons = (): void => {
            const pay = smallButton("Mark paid", true);
            const move = smallButton("Move day");
            pay.addEventListener("click", () => edit("pay"));
            move.addEventListener("click", () => edit("move"));
            actions.replaceChildren(pay, move);
        };

        const edit = (mode: "pay" | "move"): void => {
            const input = inlineInput("date", mode === "pay" ? today : due);
            if (mode === "pay") {
                input.min = expense.exp_date;
                input.max = today;
            } else {
                input.min = today;
            }
            input.setAttribute("aria-label", mode === "pay" ? "Day it was paid" : "New pay day");
            const save = smallButton(mode === "pay" ? "Save payment" : "Save day", true);
            const cancel = smallButton("Cancel");
            cancel.addEventListener("click", showButtons);
            save.addEventListener("click", async () => {
                owedMessage.hidden = true;
                save.disabled = true;
                try {
                    if (mode === "pay") await payCashExpense(expense.exp_id, input.value);
                    else await rescheduleCashExpense(expense.exp_id, input.value);
                    await onChange();
                } catch (err) {
                    save.disabled = false;
                    owedMessage.textContent = String(err);
                    owedMessage.hidden = false;
                }
            });
            actions.replaceChildren(input, save, cancel);
            input.focus();
        };

        showButtons();
    }
}
