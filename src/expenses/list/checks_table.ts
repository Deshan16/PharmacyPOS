/** The table of an expense's checks: "Mark written" / "Move day" before writing, "Mark issued" after. */

import Decimal from "decimal.js";
import { formatMoney } from "../../utilities";
import { handOverExpenseCheck, issueExpenseCheck, rescheduleExpenseCheck } from "../api";
import { unallocated } from "../calc";
import { CHECK_NUMBER_MAX } from "../constants";
import { element, inlineInput, smallButton, textCell } from "../dom";
import { formatIsoDay, toIso } from "../format";
import type { ExpenseCheck, ExpenseRow } from "../types";
import { addCheckControl } from "./add_check";

type Mode = "issue" | "move" | "handover";

/** The check being edited inline right now (only one at a time). */
let checkEdit: { checkId: number, mode: Mode } | null = null;

export function cancelCheckEdit(): void {
    checkEdit = null;
}

/** The boxes of the row being edited, and how to save them. `save` throws what should be shown. */
interface Editor {
    focus: HTMLInputElement,
    save: () => Promise<void>,
}

/** Marks the box and stops the save with `message`. */
function invalid(input: HTMLInputElement, message: string): never {
    input.classList.add("invalid");
    throw message;
}

/** Two labels side by side: written or not, then issued to the company or not. */
function statusPills(check: ExpenseCheck): HTMLElement {
    const box = element("div", "status_pills");
    box.append(
        check.status === "ISSUED"
            ? element("span", "pill pill_written", "Written")
            : element("span", "pill pill_todo", "To write"),
        check.handed_over_date
            ? element("span", "pill pill_done", "Issued")
            : element("span", "pill pill_pending", "Not issued"),
    );
    return box;
}

function dateCell(row: HTMLTableRowElement, value: string | null): void {
    textCell(row, value ? formatIsoDay(value) : null, "check_date");
}

/** "Write on": the planned day, or a date box while moving the check. */
function plannedCell(row: HTMLTableRowElement, check: ExpenseCheck, mode: Mode | null): Editor | null {
    if (mode !== "move") {
        dateCell(row, check.planned_date);
        return null;
    }
    const input = inlineInput("date", check.planned_date);
    input.min = toIso(new Date());
    row.insertCell().appendChild(input);
    return {
        focus: input,
        save: () => {
            if (!input.value || input.value < toIso(new Date())) invalid(input, "Pick today or a later day");
            return rescheduleExpenseCheck(check.check_id, input.value);
        },
    };
}

/** "Check no.", "Written on", "Check due": boxes while marking the check written. */
function writtenCells(row: HTMLTableRowElement, check: ExpenseCheck, mode: Mode | null): Editor | null {
    if (mode !== "issue") {
        textCell(row, check.check_number);
        dateCell(row, check.issued_date);
        dateCell(row, check.check_due_date);
        return null;
    }
    const number = inlineInput("text", "");
    number.maxLength = CHECK_NUMBER_MAX;
    number.placeholder = "e.g. 004512";
    const written = inlineInput("date", toIso(new Date()));
    written.max = toIso(new Date());
    const due = inlineInput("date", "");
    for (const input of [number, written, due]) row.insertCell().appendChild(input);
    return {
        focus: number,
        save: () => {
            if (number.value.trim() === "") {
                number.focus();
                invalid(number, "Enter the cheque number");
            }
            if (!written.value) invalid(written, "Select the day the cheque was written");
            if (due.value && due.value < written.value) invalid(due, "The cheque due date cannot be before the day it was written");
            return issueExpenseCheck(check.check_id, number.value.trim(), written.value, due.value || null);
        },
    };
}

/** "Issued on": a date box while marking the check issued. */
function handOverCell(row: HTMLTableRowElement, check: ExpenseCheck, mode: Mode | null): Editor | null {
    if (mode !== "handover") {
        dateCell(row, check.handed_over_date);
        return null;
    }
    const input = inlineInput("date", toIso(new Date()));
    input.min = check.issued_date ?? "";
    input.max = toIso(new Date());
    input.setAttribute("aria-label", "Day it was issued");
    row.insertCell().appendChild(input);
    return {
        focus: input,
        save: () => {
            const day = input.value;
            if (!day || day > toIso(new Date()) || (check.issued_date && day < check.issued_date)) {
                invalid(input, "Pick a day from when the cheque was written up to today");
            }
            return handOverExpenseCheck(check.check_id, day);
        },
    };
}

/** A button that puts the check's row into edit mode. */
function modeButton(text: string, check: ExpenseCheck, mode: Mode, rerender: () => void, primary = false): HTMLButtonElement {
    const button = smallButton(text, primary);
    button.addEventListener("click", () => {
        checkEdit = { checkId: check.check_id, mode };
        rerender();
    });
    return button;
}

/** Save / Cancel of the row being edited, also on Enter and Escape. */
function editButtons(row: HTMLTableRowElement, actions: HTMLTableCellElement, editor: Editor,
    message: HTMLElement, rerender: () => void, onChange: () => Promise<void>): void {
    const saveButton = smallButton("Save", true);
    const cancelButton = smallButton("Cancel");
    actions.append(saveButton, cancelButton);
    cancelButton.addEventListener("click", () => {
        checkEdit = null;
        rerender();
    });

    const save = async (): Promise<void> => {
        message.hidden = true;
        try {
            const saving = editor.save();   // throws first if a box is not usable
            saveButton.disabled = true;
            await saving;
            checkEdit = null;
            await onChange();
        } catch (err) {
            saveButton.disabled = false;
            message.textContent = String(err);
            message.hidden = false;
        }
    };
    saveButton.addEventListener("click", () => void save());
    row.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Enter") {
            event.preventDefault();
            void save();
        } else if (event.key === "Escape") {
            event.preventDefault();
            cancelButton.click();
        }
    });
}

export function renderChecks(box: HTMLElement, expense: ExpenseRow, onChange: () => Promise<void>): void {
    box.innerHTML = "";

    const written = expense.checks.filter((c) => c.status === "ISSUED")
        .reduce((sum, c) => sum.plus(new Decimal(c.amount)), new Decimal(0));
    const head = element("div", "checks_head");
    head.appendChild(element("span", "detail_label", "Cheques"));
    head.appendChild(element("small", "check_limit_hint", `${formatMoney(written)} of ${formatMoney(new Decimal(expense.price))} written`));
    box.appendChild(head);
    if (unallocated(expense).gt(0)) box.appendChild(addCheckControl(expense, onChange));

    if (expense.checks.length === 0) {
        box.appendChild(element("p", "check_limit_hint", "No cheques allocated yet."));
        return;
    }

    const message = element("p", "form_msg error");
    message.hidden = true;
    const rerender = (): void => renderChecks(box, expense, onChange);

    const wrap = element("div", "checks_scroll");
    const table = element("table", "checks_table");
    const headRow = table.createTHead().insertRow();
    ["Amount", "Status", "Write on", "Cheque no.", "Written on", "Cheque due", "Issued on", ""].forEach((title, index) => {
        headRow.appendChild(element("th", index === 0 ? "num" : "", title));
    });
    const body = table.createTBody();
    wrap.appendChild(table);
    box.append(wrap, message);

    for (const check of expense.checks) {
        const row = body.insertRow();
        const mode = checkEdit?.checkId === check.check_id ? checkEdit.mode : null;

        textCell(row, formatMoney(new Decimal(check.amount)), "num");
        row.insertCell().appendChild(statusPills(check));
        // The order of these three calls is the order of the columns.
        const move = plannedCell(row, check, mode);
        const issue = writtenCells(row, check, mode);
        const handOver = handOverCell(row, check, mode);
        const editor = move ?? issue ?? handOver;

        const actions = row.insertCell();
        actions.className = "check_actions";
        if (check.handed_over_date) continue;   // issued: nothing left to do

        if (editor) {
            editButtons(row, actions, editor, message, rerender, onChange);
            editor.focus.focus();
        } else if (check.status === "ISSUED") {
            actions.append(modeButton("Mark issued", check, "handover", rerender, true));
        } else {
            actions.append(
                modeButton("Mark written", check, "issue", rerender, true),
                modeButton("Move day", check, "move", rerender),
            );
        }
    }
}