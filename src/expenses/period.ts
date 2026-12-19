/** The Day | Month | Cheque due nav bar, and loading what it points at. */

import Decimal from "decimal.js";
import { formatMoney, mustGet } from "../utilities";
import { listChecksDue, listExpenses, listExpensesMonth, listUnallocatedChecks, listUnpaidCash } from "./api";
import { hidePageError, showPageError } from "./dom";
import { formatDay, formatMonth, isThisMonth, isToday, plural, toIso } from "./format";
import { renderDue } from "./due/due_view";
import { hideFormMessage } from "./form/expense_form";
import { renderOwed, renderOwedNote } from "./list/cash_owed";
import { cancelCheckEdit } from "./list/checks_table";
import { renderExpenseRows } from "./list/expense_table";
import { renderUnallocated } from "./list/unallocated";
import type { ExpensesDay, ExpensesMonth } from "./types";

const tabs = document.querySelectorAll<HTMLButtonElement>(".tab");
const dayPanel = mustGet<HTMLElement>("#day_panel");
const monthPanel = mustGet<HTMLElement>("#month_panel");
const duePanel = mustGet<HTMLElement>("#due_panel");
const prevButton = mustGet<HTMLButtonElement>("#period_prev");
const nextButton = mustGet<HTMLButtonElement>("#period_next");
const periodLabel = mustGet<HTMLSpanElement>("#period_label");
const dayOwed = mustGet<HTMLElement>("#day_owed");
const monthOwed = mustGet<HTMLElement>("#month_owed");
const totalSpent = mustGet<HTMLElement>("#total_spent");
const expenseCount = mustGet<HTMLElement>("#expense_count");
const expensesBody = mustGet<HTMLTableSectionElement>("#expenses_body");
const emptyMessage = mustGet<HTMLElement>("#expenses_empty");
const expensesHint = mustGet<HTMLElement>("#expenses_hint");
const monthTotal = mustGet<HTMLElement>("#month_total");
const monthCount = mustGet<HTMLElement>("#month_count");
const monthBody = mustGet<HTMLTableSectionElement>("#month_body");
const monthEmpty = mustGet<HTMLElement>("#month_empty");

type View = "day" | "month" | "due";

let view: View = "day";
/** The day shown in the Day view; the Month view shows the month that contains it. */
let viewDate = new Date();
/** The month shown in the Cheque due view. Kept apart from `viewDate` because it looks ahead, not back. */
let dueMonth = new Date();
let requestCounter = 0;

async function loadDay(date: Date): Promise<void> {
    const thisRequest = ++requestCounter;
    try {
        const [day, owed, toAllocate] = await Promise.all([listExpenses(toIso(date)), listUnpaidCash(), listUnallocatedChecks()]);
        if (thisRequest !== requestCounter) return;
        renderDay(day);
        renderOwed(owed, reload);
        renderUnallocated(toAllocate, reload);
    } catch (err) {
        if (thisRequest === requestCounter) showPageError(String(err));
    }
}

function renderDay(day: ExpensesDay): void {
    totalSpent.textContent = formatMoney(new Decimal(day.total));
    expenseCount.textContent = plural(day.expenses.length);
    emptyMessage.hidden = day.expenses.length > 0;
    expensesHint.hidden = day.expenses.length === 0;

    renderOwedNote(dayOwed, day.expenses);
    renderExpenseRows(expensesBody, day.expenses, true, reload);
}

/* ---------- the month ---------- */

async function loadMonth(date: Date): Promise<void> {
    const thisRequest = ++requestCounter;
    try {
        const month = await listExpensesMonth(toIso(date));
        if (thisRequest !== requestCounter) return;
        renderMonth(month);
    } catch (err) {
        if (thisRequest === requestCounter) showPageError(String(err));
    }
}

function renderMonth(month: ExpensesMonth): void {
    monthTotal.textContent = formatMoney(new Decimal(month.total));
    monthCount.textContent = plural(month.expenses.length);
    monthEmpty.hidden = month.expenses.length > 0;

    renderOwedNote(monthOwed, month.expenses);
    renderExpenseRows(monthBody, month.expenses, false, reload);
}

/* ---------- cheques falling due ---------- */

async function loadDue(month: Date): Promise<void> {
    const thisRequest = ++requestCounter;
    try {
        const checks = await listChecksDue(toIso(month));
        if (thisRequest !== requestCounter) return;
        renderDue(month, checks);
    } catch (err) {
        if (thisRequest === requestCounter) showPageError(String(err));
    }
}

export function reload(): Promise<void> {
    hidePageError();
    if (view === "day") return loadDay(viewDate);
    return view === "month" ? loadMonth(viewDate) : loadDue(dueMonth);
}

/** Drops messages and half-done edits before showing something else. */
function leavePeriod(): void {
    hideFormMessage();
    cancelCheckEdit();
}

/** Label and arrows of the nav bar. Works from `view` and `viewDate` alone, so it can run before data arrives. */
function updatePeriodBar(): void {
    if (view === "day") {
        const today = isToday(viewDate);
        periodLabel.textContent = today ? `Today, ${formatDay(viewDate)}` : formatDay(viewDate);
        nextButton.disabled = today;
        prevButton.setAttribute("aria-label", "Previous day");
        nextButton.setAttribute("aria-label", "Next day");
    } else if (view === "due") {
        // Due dates lie ahead as well as behind, so there is no limit going forward.
        periodLabel.textContent = formatMonth(dueMonth);
        nextButton.disabled = false;
        prevButton.setAttribute("aria-label", "Previous month");
        nextButton.setAttribute("aria-label", "Next month");
    } else {
        const current = isThisMonth(viewDate);
        periodLabel.textContent = formatMonth(viewDate);
        nextButton.disabled = current;
        prevButton.setAttribute("aria-label", "Previous month");
        nextButton.setAttribute("aria-label", "Next month");
    }
}

function setView(next: View): void {
    view = next;
    tabs.forEach((tab) => {
        const active = tab.getAttribute("data-view") === next;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
    });
    dayPanel.hidden = next !== "day";
    monthPanel.hidden = next !== "month";
    duePanel.hidden = next !== "due";
    leavePeriod();
    updatePeriodBar();
    void reload();
}

/** Jumps to now, keeping the current Day / Month view. (The Cheque due month is left where it is.) */
export function showToday(): Promise<void> {
    viewDate = new Date();
    updatePeriodBar();
    return reload();
}

export function initPeriodBar(): void {
    tabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            const next = tab.getAttribute("data-view") as View;
            if (next !== view) setView(next);
        });
    });

    prevButton.addEventListener("click", () => {
        leavePeriod();
        if (view === "day") {
            viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() - 1);
        } else if (view === "due") {
            dueMonth = new Date(dueMonth.getFullYear(), dueMonth.getMonth() - 1, 1);
        } else {
            viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
        }
        updatePeriodBar();
        void reload();
    });

    nextButton.addEventListener("click", () => {
        if (nextButton.disabled) return;
        leavePeriod();
        if (view === "day") {
            viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() + 1);
        } else if (view === "due") {
            dueMonth = new Date(dueMonth.getFullYear(), dueMonth.getMonth() + 1, 1);
        } else {
            const target = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
            viewDate = isThisMonth(target) ? new Date() : target;     // landing on this month means "today"
        }
        updatePeriodBar();
        void reload();
    });

    updatePeriodBar();
}
