/** The three-dot menu of an expense: edit amount, remove. */

import Decimal from "decimal.js";
import { mustGet } from "../../utilities";
import { deleteExpense, editExpenseAmount } from "../api";
import { element, filterAmount, showPageError } from "../dom";
import { formatIsoDay, toIso } from "../format";
import type { ExpenseRow } from "../types";

const rowMenu = mustGet<HTMLDivElement>("#row_menu");
const menuEdit = mustGet<HTMLButtonElement>("#menu_edit");
const menuRemove = mustGet<HTMLButtonElement>("#menu_remove");
const amountDialog = mustGet<HTMLDialogElement>("#amount_dialog");
const amountForm = mustGet<HTMLFormElement>("#amount_form");
const amountHint = mustGet<HTMLElement>("#amount_hint");
const newAmountInput = mustGet<HTMLInputElement>("#new_amount");
const amountMessage = mustGet<HTMLParagraphElement>("#amount_msg");
const amountCancel = mustGet<HTMLButtonElement>("#amount_cancel");

let menuExpense: ExpenseRow | null = null;
let menuOpener: HTMLButtonElement | null = null;

export function closeMenu(): void {
    rowMenu.hidden = true;
    menuOpener?.setAttribute("aria-expanded", "false");
    menuExpense = null;
    menuOpener = null;
}

export function menuButton(expense: ExpenseRow): HTMLButtonElement {
    const button = element("button", "delete_btn menu_btn", "⋮");
    button.type = "button";
    button.setAttribute("aria-label", "Expense actions");
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => {
        const wasOpen = menuOpener === button;
        closeMenu();
        if (wasOpen) return;
        menuExpense = expense;
        menuOpener = button;
        button.setAttribute("aria-expanded", "true");
        // only today's expenses can be removed
        const removable = expense.exp_date === toIso(new Date());
        menuRemove.disabled = !removable;
        menuRemove.title = removable ? "" : "Only today's expenses can be removed";
        menuRemove.textContent = "Remove";
        rowMenu.hidden = false;
        // open to the right of the dots, or to their left when there is no room
        const at = button.getBoundingClientRect();
        const left = at.right + rowMenu.offsetWidth + 6 <= window.innerWidth ? at.right + 4 : at.left - rowMenu.offsetWidth - 4;
        rowMenu.style.left = `${left}px`;
        rowMenu.style.top = `${Math.min(at.top, window.innerHeight - rowMenu.offsetHeight - 8)}px`;
        menuEdit.focus();
    });
    return button;
}

export function initRowMenu(onChange: () => Promise<void>, onRemoved: (expId: number) => void): void {
    let editingExpId = 0;

    menuRemove.addEventListener("click", async () => {
        if (!menuExpense) return;
        if (menuRemove.textContent === "Remove") {        // first click only asks
            menuRemove.textContent = "Click again to remove";
            return;
        }
        const expId = menuExpense.exp_id;
        closeMenu();
        try {
            await deleteExpense(expId);
            onRemoved(expId);
            await onChange();
        } catch (err) {
            showPageError(String(err));
        }
    });

    menuEdit.addEventListener("click", () => {
        if (!menuExpense) return;
        editingExpId = menuExpense.exp_id;
        amountHint.textContent = `${menuExpense.name}, recorded ${formatIsoDay(menuExpense.exp_date)}`;
        newAmountInput.value = new Decimal(menuExpense.price).toFixed(2);
        amountMessage.hidden = true;
        closeMenu();
        amountDialog.showModal();
        newAmountInput.select();
    });

    newAmountInput.addEventListener("input", () => filterAmount(newAmountInput));
    amountCancel.addEventListener("click", () => amountDialog.close());
    amountForm.addEventListener("submit", async (event: SubmitEvent) => {
        event.preventDefault();
        amountMessage.hidden = true;
        try {
            await editExpenseAmount(editingExpId, newAmountInput.value);
            amountDialog.close();
            await onChange();
        } catch (err) {
            amountMessage.textContent = String(err);
            amountMessage.hidden = false;
        }
    });

    document.addEventListener("click", (event) => {
        const target = event.target as Node;
        if (!rowMenu.contains(target) && !menuOpener?.contains(target)) closeMenu();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || rowMenu.hidden) return;
        const opener = menuOpener;
        closeMenu();
        opener?.focus();
    });
    window.addEventListener("resize", closeMenu);
    document.addEventListener("scroll", closeMenu, true);
}
