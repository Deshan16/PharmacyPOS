/** The search bar: finds expenses of any day and shows them in place of the current view. */

import { mustGet } from "../utilities";
import { searchExpenses } from "./api";
import { hidePageError, showPageError } from "./dom";
import { plural } from "./format";
import { cancelCheckEdit } from "./list/checks_table";
import { renderExpenseRows } from "./list/expense_table";
import { reload } from "./period";

const DEBOUNCE_MS = 300;

const page = mustGet<HTMLElement>(".expenses_page");
const textInput = mustGet<HTMLInputElement>("#search_text");
const dateInput = mustGet<HTMLInputElement>("#search_date");
const clearButton = mustGet<HTMLButtonElement>("#search_clear");
const panel = mustGet<HTMLElement>("#search_panel");
const count = mustGet<HTMLElement>("#search_count");
const body = mustGet<HTMLTableSectionElement>("#search_body");
const empty = mustGet<HTMLElement>("#search_empty");

let timer: number | undefined;
/** Only the answer to the newest request is shown. */
let requestCounter = 0;

function isSearching(): boolean {
    return textInput.value.trim() !== "" || dateInput.value !== "";
}

function showPanel(show: boolean): void {
    panel.hidden = !show;
    page.classList.toggle("searching", show);
}

async function runSearch(): Promise<void> {
    if (!isSearching()) return;
    const thisRequest = ++requestCounter;
    try {
        const expenses = await searchExpenses(textInput.value.trim(), dateInput.value || null);
        if (thisRequest !== requestCounter) return;
        hidePageError();
        count.textContent = plural(expenses.length);
        empty.hidden = expenses.length > 0;
        renderExpenseRows(body, expenses, false, refresh);
        showPanel(true);
    } catch (err) {
        if (thisRequest === requestCounter) showPageError(String(err));
    }
}

/** After a change made from a result: update the results and the view hidden behind them. */
async function refresh(): Promise<void> {
    await reload();
    await runSearch();
}

/** Waits for typing to pause before asking the backend. */
function scheduleSearch(): void {
    window.clearTimeout(timer);
    requestCounter++;               // an answer still on its way is for old input
    cancelCheckEdit();
    if (!isSearching()) {
        body.innerHTML = "";
        showPanel(false);
        hidePageError();
        void reload();
        return;
    }
    timer = window.setTimeout(() => void runSearch(), DEBOUNCE_MS);
}

function clearSearch(): void {
    if (!isSearching() && panel.hidden) return;
    textInput.value = "";
    dateInput.value = "";
    scheduleSearch();
}

export function initSearch(): void {
    textInput.addEventListener("input", scheduleSearch);
    dateInput.addEventListener("input", scheduleSearch);
    clearButton.addEventListener("click", clearSearch);
    // Using the Day / Month / Cheque due bar leaves the search.
    document.querySelectorAll<HTMLButtonElement>(".tab, #period_prev, #period_next, #open_expense")
        .forEach((button) => button.addEventListener("click", clearSearch));
}
