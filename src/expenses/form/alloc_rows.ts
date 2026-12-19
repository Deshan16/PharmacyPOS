/** Check allocation in the add-expense form: how the amount is split into checks. */

import Decimal from "decimal.js";
import { formatMoney, mustGet } from "../../utilities";
import { CHECKS_MAX } from "../constants";
import { filterAmount } from "../dom";
import { addDays, parseDecimal, toIso } from "../format";
import type { NewCheck } from "../types";

/** One "amount + day to write it" row of the check allocation in the add-expense form. */
interface AllocRow {
    root: HTMLElement,
    amount: HTMLInputElement,
    date: HTMLInputElement,
}

const priceInput = mustGet<HTMLInputElement>("#exp_price");
const allocRowsBox = mustGet<HTMLDivElement>("#alloc_rows");
const allocSummary = mustGet<HTMLElement>("#alloc_summary");
const allocError = mustGet<HTMLElement>("#err_alloc");
const addAllocButton = mustGet<HTMLButtonElement>("#add_alloc");

const allocRows: AllocRow[] = [];

export function allocatedTotal(): Decimal {
    return allocRows.reduce((sum, row) => {
        const amount = parseDecimal(row.amount.value);
        return amount !== null && amount.gt(0) ? sum.plus(amount) : sum;
    }, new Decimal(0));
}

export function updateAllocSummary(): void {
    const price = parseDecimal(priceInput.value);
    const allocated = allocatedTotal();
    allocSummary.classList.remove("ok", "over");
    if (price === null || price.lte(0)) {
        allocSummary.textContent = `Allocated ${formatMoney(allocated)}`;
        return;
    }
    const left = price.minus(allocated);
    if (left.isZero()) {
        allocSummary.textContent = `${formatMoney(allocated)} of ${formatMoney(price)} allocated`;
        allocSummary.classList.add("ok");
    } else if (left.gt(0)) {
        allocSummary.textContent = `${formatMoney(allocated)} of ${formatMoney(price)} allocated, ${formatMoney(left)} left`;
    } else {
        allocSummary.textContent = `${formatMoney(allocated)} of ${formatMoney(price)} allocated, ${formatMoney(left.abs())} too much`;
        allocSummary.classList.add("over");
    }
}

function addAllocRow(amount: string, date: string): void {
    if (allocRows.length >= CHECKS_MAX) return;

    const root = document.createElement("div");
    root.className = "alloc_row";

    const amountLabel = document.createElement("label");
    amountLabel.className = "field";
    const amountText = document.createElement("span");
    amountText.textContent = "Amount";
    const amountInput = document.createElement("input");
    amountInput.type = "text";
    amountInput.inputMode = "decimal";
    amountInput.placeholder = "0.00";
    amountInput.autocomplete = "off";
    amountInput.value = amount;
    amountLabel.append(amountText, amountInput);

    const dateLabel = document.createElement("label");
    dateLabel.className = "field";
    const dateText = document.createElement("span");
    dateText.textContent = "Write on";
    const dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.min = toIso(new Date());
    dateInput.value = date;
    dateLabel.append(dateText, dateInput);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "delete_btn alloc_remove";
    removeButton.textContent = "✕";
    removeButton.setAttribute("aria-label", "Remove this cheque");

    root.append(amountLabel, dateLabel, removeButton);
    allocRowsBox.appendChild(root);

    const row: AllocRow = { root: root, amount: amountInput, date: dateInput };
    allocRows.push(row);

    amountInput.addEventListener("input", () => {
        filterAmount(amountInput);
        amountInput.classList.remove("invalid");
        allocError.hidden = true;
        updateAllocSummary();
    });
    dateInput.addEventListener("input", () => {
        dateInput.classList.remove("invalid");
        allocError.hidden = true;
    });
    removeButton.addEventListener("click", () => {
        allocRows.splice(allocRows.indexOf(row), 1);
        root.remove();
        addAllocButton.hidden = false;
        updateAllocSummary();
    });

    addAllocButton.hidden = allocRows.length >= CHECKS_MAX;
    updateAllocSummary();
}

export function clearAllocRows(): void {
    allocRows.length = 0;
    allocRowsBox.innerHTML = "";
    allocError.hidden = true;
}

/** A new line for the next check, one day after the last one. The amount is left for the admin. */
function addNextAllocRow(): void {
    const last = allocRows[allocRows.length - 1];
    let day = toIso(new Date());
    if (last?.date.value) {
        const [year, month, dayOfMonth] = last.date.value.split("-").map(Number);
        day = toIso(addDays(new Date(year, month - 1, dayOfMonth), 1));
    }
    addAllocRow("", day);
    allocRows[allocRows.length - 1].amount.focus();
}

/** The checks typed in. Marks unusable boxes and returns the first of them, if any. */
export function readChecks(): { checks: NewCheck[], badInput: HTMLInputElement | null } {
    const today = toIso(new Date());
    const checks: NewCheck[] = [];
    let badInput: HTMLInputElement | null = null;
    for (const row of allocRows) {
        // A line with no amount means "allocate later".
        if (row.amount.value.trim() === "") {
            row.amount.classList.remove("invalid");
            row.date.classList.remove("invalid");
            continue;
        }
        const amount = parseDecimal(row.amount.value);
        const amountBad = amount === null || amount.lte(0) || amount.decimalPlaces() > 2;
        const dateBad = !row.date.value || row.date.value < today;
        row.amount.classList.toggle("invalid", amountBad);
        row.date.classList.toggle("invalid", dateBad);
        if (amountBad) badInput ??= row.amount;
        if (dateBad) badInput ??= row.date;
        if (!amountBad && !dateBad) checks.push({ amount: amount.toFixed(2), planned_date: row.date.value });
    }
    return { checks, badInput };
}

/** Called when "By check" is chosen: there is always at least one line to type in. */
export function ensureAllocRow(): void {
    if (allocRows.length === 0) addAllocRow("", toIso(new Date()));
}

export function initAllocRows(): void {
    addAllocButton.addEventListener("click", addNextAllocRow);
}
