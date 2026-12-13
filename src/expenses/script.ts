import Decimal from "decimal.js";
import { invoke } from "@tauri-apps/api/core";
import { isAdmin, requireUser } from "../auth";
import { inputFilter, mustGet } from "../utilities";

interface NewExpense {
    name: string,
    price: string,
    note: string | null,
}

interface ExpenseRow {
    exp_id: number,
    name: string,
    price: string,
    note: string | null,
    exp_time: string,
    /** Full name (or username) of who recorded it; `null` for expenses saved before this was tracked. */
    added_by: string | null,
}

interface ExpensesDay {
    date: string,
    total: string,
    expenses: ExpenseRow[],
}

const user = await requireUser();
if (!isAdmin(user)) {
    // this page is for admins only (the backend refuses everyone else anyway): stop here
    document.body.textContent = "Only an admin can manage expenses.";
    await new Promise<never>(() => {});
}

const form = mustGet<HTMLFormElement>("#expense_form");
const nameInput = mustGet<HTMLInputElement>("#exp_name");
const priceInput = mustGet<HTMLInputElement>("#exp_price");
const noteInput = mustGet<HTMLTextAreaElement>("#exp_note");
const noteCount = mustGet<HTMLElement>("#note_count");
const nameError = mustGet<HTMLElement>("#err_name");
const priceError = mustGet<HTMLElement>("#err_price");
const formMessage = mustGet<HTMLParagraphElement>("#form_msg");
const submitButton = mustGet<HTMLButtonElement>("#submit_expense");
const todayHint = mustGet<HTMLElement>("#today_hint");

const prevButton = mustGet<HTMLButtonElement>("#day_prev");
const nextButton = mustGet<HTMLButtonElement>("#day_next");
const dayLabel = mustGet<HTMLSpanElement>("#day_label");
const totalSpent = mustGet<HTMLSpanElement>("#total_spent");
const expenseCount = mustGet<HTMLSpanElement>("#expense_count");
const expensesBody = mustGet<HTMLTableSectionElement>("#expenses_body");
const emptyMessage = mustGet<HTMLParagraphElement>("#expenses_empty");

const NAME_MAX = 400;
const NOTE_MAX = 2000;
const PRICE_MAX = new Decimal("99999999.99");      // expens.price is DECIMAL(10, 2)
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let viewDate = new Date();          // the day shown on the right
let requestCounter = 0;             // so a slow old response can't overwrite a newer one
let saving = false;
let armedButton: HTMLButtonElement | null = null;      // the delete button waiting for its second click
let armedTimer = 0;


/* ---------- backend ---------- */

function addExpense(expense: NewExpense): Promise<void> {
    return invoke("add_expense", { expense: expense });
}

function listExpenses(date: string): Promise<ExpensesDay> {
    return invoke<ExpensesDay>("list_expenses", { date: date });
}

function deleteExpense(expId: number): Promise<void> {
    return invoke("delete_expense", { expId: expId });
}


/* ---------- formatting ---------- */

/** 2450000.5 becomes "Rs. 2,450,000.50" */
function formatMoney(value: Decimal): string {
    const [whole, cents] = value.toFixed(2).split(".");
    return `Rs. ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

const toIso = (d: Date): string => d.toLocaleDateString("sv-SE");        // "YYYY-MM-DD" in local time
const formatDay = (d: Date): string => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const isToday = (d: Date): boolean => toIso(d) === toIso(new Date());   // checked each time, so it is right after midnight too

/** Decimal() throws on "" or "."; this returns null instead. */
function parseDecimal(text: string): Decimal | null {
    try {
        return text.trim() === "" ? null : new Decimal(text);
    } catch {
        return null;
    }
}


/* ---------- the form ---------- */

function setFieldError(input: HTMLInputElement, errorEl: HTMLElement, message: string | null): void {
    errorEl.hidden = message === null;
    errorEl.textContent = message ?? "";
    input.classList.toggle("invalid", message !== null);
}

function showMessage(text: string, isError: boolean): void {
    formMessage.textContent = text;
    formMessage.classList.toggle("error", isError);
    formMessage.hidden = false;
}

/** Keep digits and one dot, and at most 2 decimals, so the amount always fits the database column. */
function filterAmount(): void {
    inputFilter(priceInput);
    const [whole, decimals] = priceInput.value.split(".");
    if (decimals !== undefined) priceInput.value = `${whole}.${decimals.slice(0, 2)}`;
}

/**
 *  Check the form and show every problem.
 * @returns the values to send, or null when something is wrong.
 */
function validateForm(): NewExpense | null {
    const name = nameInput.value.trim();
    const price = parseDecimal(priceInput.value);
    
    let nameProblem: string | null = null;
    if (name === "") nameProblem = "Enter what the money was spent on";
    else if (Array.from(name).length > NAME_MAX) nameProblem = `The name is too long (${NAME_MAX} characters at most)`;
    
    let priceProblem: string | null = null;
    if (price === null) priceProblem = "Enter the amount";
    else if (price.lte(0)) priceProblem = "Amount must be more than 0";
    else if (price.gt(PRICE_MAX)) priceProblem = "Amount is too large";
    
    setFieldError(nameInput, nameError, nameProblem);
    setFieldError(priceInput, priceError, priceProblem);
    
    if (nameProblem) nameInput.focus();
    else if (priceProblem) priceInput.focus();
    if (nameProblem || priceProblem || price === null) return null;
    
    const note = noteInput.value.trim();
    return { name: name, price: price.toFixed(2), note: note === "" ? null : note };
}

form.addEventListener("input", () => {
    formMessage.hidden = true;
    setFieldError(nameInput, nameError, null);
    setFieldError(priceInput, priceError, null);
    noteCount.textContent = `${Array.from(noteInput.value).length} / ${NOTE_MAX}`;
});

priceInput.addEventListener("input", filterAmount);

form.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();                  // otherwise the page reloads
    if (saving) return;
    
    const expense = validateForm();
    if (!expense) return;
    
    saving = true;                           // a double click must not record the expense twice
    submitButton.disabled = true;
    try {
        await addExpense(expense);
        form.reset();
        noteCount.textContent = `0 / ${NOTE_MAX}`;
        showMessage(`${expense.name} was added`, false);
        nameInput.focus();
        viewDate = new Date();               // new expenses belong to today: show today
        await loadDay();
    } catch (err) {
        showMessage(String(err), true);      // the fields stay filled so nothing has to be typed again
    } finally {
        saving = false;
        submitButton.disabled = false;
    }
});


/* ---------- the day ---------- */

async function loadDay(): Promise<void> {
    const thisRequest = ++requestCounter;
    try {
        const day = await listExpenses(toIso(viewDate));
        if (thisRequest !== requestCounter) return;
        renderDay(day);
    } catch (err) {
        if (thisRequest === requestCounter) showMessage(String(err), true);
    }
}

function renderDay(day: ExpensesDay): void {
    const today = isToday(viewDate);
    todayHint.textContent = `Recorded for today, ${formatDay(new Date())}, by ${user.full_name?.trim() || user.username}`;
    dayLabel.textContent = today ? `Today, ${formatDay(viewDate)}` : formatDay(viewDate);
    nextButton.disabled = today;                           // nothing to see after today
    
    totalSpent.textContent = formatMoney(new Decimal(day.total));
    const count = day.expenses.length;
    expenseCount.textContent = `${count} expense${count === 1 ? "" : "s"}`;
    emptyMessage.hidden = count > 0;
    
    disarmDelete();
    expensesBody.innerHTML = "";
    day.expenses.forEach((expense) => {
        const row = expensesBody.insertRow();
        row.insertCell().textContent = expense.exp_time;
        
        const itemCell = row.insertCell();
        const itemName = document.createElement("span");
        itemName.className = "item_name";
        itemName.textContent = expense.name;
        itemCell.appendChild(itemName);
        if (expense.note) {
            const itemNote = document.createElement("span");
            itemNote.className = "item_note";
            itemNote.textContent = expense.note;
            itemNote.title = expense.note;
            itemCell.appendChild(itemNote);
        }
        
        const byCell = row.insertCell();
        byCell.className = "by_cell";
        byCell.textContent = expense.added_by ?? "-";
        
        const priceCell = row.insertCell();
        priceCell.className = "num";
        priceCell.textContent = formatMoney(new Decimal(expense.price));
        
        const actionCell = row.insertCell();
        if (today) actionCell.appendChild(deleteButton(expense.exp_id));       // only today's mistakes can be removed
    });
}


/* ---------- removing a mistake: click once to arm, click again to remove ---------- */

function disarmDelete(): void {
    window.clearTimeout(armedTimer);
    if (armedButton) {
        armedButton.classList.remove("confirm");
        armedButton.textContent = "✕";
    }
    armedButton = null;
}

function deleteButton(expId: number): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "delete_btn";
    button.textContent = "✕";
    button.setAttribute("aria-label", "Remove expense");
    
    button.addEventListener("click", async () => {
        if (armedButton !== button) {
            disarmDelete();
            armedButton = button;
            button.classList.add("confirm");
            button.textContent = "Remove?";
            armedTimer = window.setTimeout(disarmDelete, 4000);       // changed your mind: it goes back by itself
            return;
        }
        
        disarmDelete();
        try {
            await deleteExpense(expId);
            await loadDay();
        } catch (err) {
            showMessage(String(err), true);
        }
    });
    return button;
}


/* ---------- day navigation ---------- */

prevButton.addEventListener("click", () => {
    formMessage.hidden = true;               // an old "was added" message does not belong to the new day
    viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() - 1);
    void loadDay();
});

nextButton.addEventListener("click", () => {
    if (isToday(viewDate)) return;
    formMessage.hidden = true;
    viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() + 1);
    void loadDay();
});

void loadDay();