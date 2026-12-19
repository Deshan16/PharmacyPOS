/** The "+ Add check" button and its inline amount + day boxes. */

import { addExpenseCheck } from "../api";
import { unallocated } from "../calc";
import { element, filterAmount, inlineInput, smallButton } from "../dom";
import { toIso } from "../format";
import type { ExpenseRow } from "../types";

/** An "+ Add check" button that turns into amount + day boxes. */
export function addCheckControl(expense: ExpenseRow, onChange: () => Promise<void>): HTMLElement {
    const box = element("div", "add_check_form");
    const showButton = (): void => {
        const open = smallButton("+ Add cheque", true);
        open.addEventListener("click", showForm);
        box.replaceChildren(open);
    };
    const showForm = (): void => {
        const amount = inlineInput("text", "");
        amount.inputMode = "decimal";
        amount.placeholder = `Up to ${unallocated(expense).toFixed(2)}`;
        amount.setAttribute("aria-label", "Cheque amount");
        amount.addEventListener("input", () => filterAmount(amount));
        const day = inlineInput("date", toIso(new Date()));
        day.min = toIso(new Date());
        day.setAttribute("aria-label", "Day to write it");
        const save = smallButton("Save cheque", true);
        const cancel = smallButton("Cancel");
        const message = element("p", "form_msg error");
        message.hidden = true;
        const submit = async (): Promise<void> => {
            if (save.disabled) return;
            message.hidden = true;
            save.disabled = true;
            try {
                await addExpenseCheck(expense.exp_id, amount.value, day.value);
                await onChange();
            } catch (err) {
                save.disabled = false;
                message.textContent = String(err);
                message.hidden = false;
            }
        };
        save.addEventListener("click", () => void submit());
        cancel.addEventListener("click", showButton);
        for (const input of [amount, day]) {
            input.addEventListener("keydown", (event) => {
                if (event.key === "Enter") void submit();
                else if (event.key === "Escape") showButton();
            });
        }
        box.replaceChildren(amount, day, save, cancel, message);
        amount.focus();
    };
    showButton();
    return box;
}
