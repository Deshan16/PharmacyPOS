import Decimal from "decimal.js";
import { invoke } from "@tauri-apps/api/core";
import { isAdmin, requireUser } from "../auth";
import { inputFilter, mustGet } from "../utilities";

interface NewExpense {
    name: string,
    price: string,
    note: string | null,
    payment_method: "CASH" | "CHECK",
    check_issued_date: string | null,
    check_due_date: string | null,
    company: string | null,
    invoice_number: string | null,
    check_number: string | null,
}

interface ExpenseRow {
    exp_id: number,
    name: string,
    price: string,
    note: string | null,
    exp_time: string,
    added_by: string | null,
    payment_method: "CASH" | "CHECK",
    check_issued_date: string | null,
    check_due_date: string | null,
    /** The day the expense was recorded, `YYYY-MM-DD`. */
    exp_date: string,
    company: string | null,
    invoice_number: string | null,
    check_number: string | null,
}

interface ExpensesDay {
    date: string,
    total: string,
    expenses: ExpenseRow[],
}

interface ExpensesMonth {
    year: number,
    month: number,
    total: string,
    expenses: ExpenseRow[],
}

interface ExpenseSettings {
    daily_check_limit: string,
}

type View = "day" | "month";

const user = await requireUser();
if (!isAdmin(user)) {
    document.body.textContent = "Only an admin can manage expenses.";
    await new Promise<never>(() => {});
}

const form = mustGet<HTMLFormElement>("#expense_form");
const nameInput = mustGet<HTMLInputElement>("#exp_name");
const companyInput = mustGet<HTMLInputElement>("#exp_company");
const invoiceInput = mustGet<HTMLInputElement>("#exp_invoice");
const priceInput = mustGet<HTMLInputElement>("#exp_price");
const paymentMethodInput = mustGet<HTMLSelectElement>("#exp_payment_method");
const checkFields = mustGet<HTMLDivElement>("#check_fields");
const checkNumberInput = mustGet<HTMLInputElement>("#check_number");
const checkNumberError = mustGet<HTMLElement>("#err_check_number");
const issuedDateInput = mustGet<HTMLInputElement>("#check_issued_date");
const dueDateInput = mustGet<HTMLInputElement>("#check_due_date");
const issuedDateError = mustGet<HTMLElement>("#err_issued_date");
const dueDateError = mustGet<HTMLElement>("#err_due_date");
const checkLimitHint = mustGet<HTMLElement>("#check_limit_hint");
const noteInput = mustGet<HTMLTextAreaElement>("#exp_note");
const noteCount = mustGet<HTMLElement>("#note_count");
const nameError = mustGet<HTMLElement>("#err_name");
const priceError = mustGet<HTMLElement>("#err_price");
const formMessage = mustGet<HTMLParagraphElement>("#form_msg");
const submitButton = mustGet<HTMLButtonElement>("#submit_expense");
const todayHint = mustGet<HTMLElement>("#today_hint");

const limitForm = mustGet<HTMLFormElement>("#limit_form");
const limitInput = mustGet<HTMLInputElement>("#daily_check_limit_input");
const limitDisplay = mustGet<HTMLElement>("#daily_check_limit_display");
const limitError = mustGet<HTMLElement>("#err_limit");
const limitMessage = mustGet<HTMLElement>("#limit_msg");
const editLimitButton = mustGet<HTMLButtonElement>("#edit_limit");
const saveLimitButton = mustGet<HTMLButtonElement>("#save_limit");
const cancelLimitButton = mustGet<HTMLButtonElement>("#cancel_limit");

const tabs = document.querySelectorAll<HTMLButtonElement>(".tab");
const dayPanel = mustGet<HTMLElement>("#day_panel");
const monthPanel = mustGet<HTMLElement>("#month_panel");
const prevButton = mustGet<HTMLButtonElement>("#period_prev");
const nextButton = mustGet<HTMLButtonElement>("#period_next");
const periodLabel = mustGet<HTMLSpanElement>("#period_label");

const totalSpent = mustGet<HTMLElement>("#total_spent");
const expenseCount = mustGet<HTMLElement>("#expense_count");
const expensesBody = mustGet<HTMLTableSectionElement>("#expenses_body");
const emptyMessage = mustGet<HTMLElement>("#expenses_empty");

const monthTotal = mustGet<HTMLElement>("#month_total");
const monthCount = mustGet<HTMLElement>("#month_count");
const monthBody = mustGet<HTMLTableSectionElement>("#month_body");
const monthEmpty = mustGet<HTMLElement>("#month_empty");

const NAME_MAX = 400;
const NOTE_MAX = 2000;
const CHECK_NUMBER_MAX = 30;
const PRICE_MAX = new Decimal("99999999.99");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

let view: View = "day";
/** The day shown in the Day view; the Month view shows the month that contains it. */
let viewDate = new Date();
let requestCounter = 0;
let saving = false;
let savingLimit = false;
let armedButton: HTMLButtonElement | null = null;
let armedTimer = 0;
let dailyCheckLimit = new Decimal("160000.00");

/* ---------- backend ---------- */

function addExpense(expense: NewExpense): Promise<void> {
    return invoke("add_expense", { expense: expense });
}

function listExpenses(date: string): Promise<ExpensesDay> {
    return invoke<ExpensesDay>("list_expenses", { date: date });
}

function listExpensesMonth(date: string): Promise<ExpensesMonth> {
    return invoke<ExpensesMonth>("list_expenses_month", { date: date });
}

function deleteExpense(expId: number): Promise<void> {
    return invoke("delete_expense", { expId: expId });
}

function getExpenseSettings(): Promise<ExpenseSettings> {
    return invoke<ExpenseSettings>("get_expense_settings");
}

function updateDailyCheckLimit(limit: string): Promise<void> {
    return invoke("update_daily_check_limit", { limit: limit });
}

/* ---------- formatting ---------- */

function formatMoney(value: Decimal): string {
    const [whole, cents] = value.toFixed(2).split(".");
    return `Rs. ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

const toIso = (d: Date): string => d.toLocaleDateString("sv-SE");
const formatDay = (d: Date): string => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const formatMonth = (d: Date): string => `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
const formatIsoDay = (value: string | null): string => {
    if (!value) return "—";
    const [year, month, day] = value.split("-").map(Number);
    return formatDay(new Date(year, month - 1, day));
};
const isToday = (d: Date): boolean => toIso(d) === toIso(new Date());
const isThisMonth = (d: Date): boolean => {
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
};
const plural = (count: number): string => `${count} expense${count === 1 ? "" : "s"}`;

function parseDecimal(text: string): Decimal | null {
    try {
        return text.trim() === "" ? null : new Decimal(text);
    } catch {
        return null;
    }
}

/** Trimmed text, or `null` when it is blank. */
function optionalText(text: string): string | null {
    const value = text.trim();
    return value === "" ? null : value;
}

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

function filterAmount(input: HTMLInputElement): void {
    inputFilter(input);
    const [whole, decimals] = input.value.split(".");
    if (decimals !== undefined) input.value = `${whole}.${decimals.slice(0, 2)}`;
}

function showLimitMessage(text: string, isError: boolean): void {
    limitMessage.textContent = text;
    limitMessage.classList.toggle("error", isError);
    limitMessage.hidden = false;
}

function renderLimit(): void {
    limitDisplay.textContent = formatMoney(dailyCheckLimit);
    checkLimitHint.textContent = `Daily check limit: ${formatMoney(dailyCheckLimit)}`;
    limitInput.value = dailyCheckLimit.toFixed(2);
}

/* ---------- the form ---------- */

function validateForm(): NewExpense | null {
    const name = nameInput.value.trim();
    const price = parseDecimal(priceInput.value);
    const paymentMethod = paymentMethodInput.value as "CASH" | "CHECK";
    const checkNumber = checkNumberInput.value.trim();

    let nameProblem: string | null = null;
    if (name === "") nameProblem = "Enter what the money was spent on";
    else if (Array.from(name).length > NAME_MAX) nameProblem = `The name is too long (${NAME_MAX} characters at most)`;

    let priceProblem: string | null = null;
    if (price === null) priceProblem = "Enter the amount";
    else if (price.lte(0)) priceProblem = "Amount must be more than 0";
    else if (price.gt(PRICE_MAX)) priceProblem = "Amount is too large";

    let checkNumberProblem: string | null = null;
    let issuedProblem: string | null = null;
    let dueProblem: string | null = null;
    if (paymentMethod === "CHECK") {
        if (checkNumber === "") checkNumberProblem = "Enter the check number";
        else if (Array.from(checkNumber).length > CHECK_NUMBER_MAX) checkNumberProblem = `The check number is too long (${CHECK_NUMBER_MAX} characters at most)`;
        if (!issuedDateInput.value) issuedProblem = "Select the check issued date";
        if (!dueDateInput.value) dueProblem = "Select the check due date";
        else if (issuedDateInput.value && dueDateInput.value < issuedDateInput.value) dueProblem = "Due date cannot be before the issued date";
    }

    setFieldError(nameInput, nameError, nameProblem);
    setFieldError(priceInput, priceError, priceProblem);
    setFieldError(checkNumberInput, checkNumberError, checkNumberProblem);
    setFieldError(issuedDateInput, issuedDateError, issuedProblem);
    setFieldError(dueDateInput, dueDateError, dueProblem);

    if (nameProblem) nameInput.focus();
    else if (priceProblem) priceInput.focus();
    else if (checkNumberProblem) checkNumberInput.focus();
    else if (issuedProblem) issuedDateInput.focus();
    else if (dueProblem) dueDateInput.focus();
    if (nameProblem || priceProblem || checkNumberProblem || issuedProblem || dueProblem || price === null) return null;

    const isCheck = paymentMethod === "CHECK";
    return {
        name: name,
        price: price.toFixed(2),
        note: optionalText(noteInput.value),
        payment_method: paymentMethod,
        check_issued_date: isCheck ? issuedDateInput.value : null,
        check_due_date: isCheck ? dueDateInput.value : null,
        company: optionalText(companyInput.value),
        invoice_number: optionalText(invoiceInput.value),
        check_number: isCheck ? checkNumber : null,
    };
}

paymentMethodInput.addEventListener("change", () => {
    const isCheck = paymentMethodInput.value === "CHECK";
    checkFields.hidden = !isCheck;
    if (isCheck && !issuedDateInput.value) issuedDateInput.value = toIso(new Date());
    if (isCheck && !dueDateInput.value) dueDateInput.value = issuedDateInput.value;
    checkNumberError.hidden = true;
    issuedDateError.hidden = true;
    dueDateError.hidden = true;
});

issuedDateInput.addEventListener("change", () => {
    dueDateInput.min = issuedDateInput.value;
    if (dueDateInput.value && dueDateInput.value < issuedDateInput.value) dueDateInput.value = issuedDateInput.value;
});

form.addEventListener("input", () => {
    formMessage.hidden = true;
    setFieldError(nameInput, nameError, null);
    setFieldError(priceInput, priceError, null);
    setFieldError(checkNumberInput, checkNumberError, null);
    noteCount.textContent = `${Array.from(noteInput.value).length} / ${NOTE_MAX}`;
});

priceInput.addEventListener("input", () => filterAmount(priceInput));

form.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving) return;

    const expense = validateForm();
    if (!expense) return;

    saving = true;
    submitButton.disabled = true;
    try {
        await addExpense(expense);
        form.reset();
        checkFields.hidden = true;
        dueDateInput.min = "";
        noteCount.textContent = `0 / ${NOTE_MAX}`;
        showMessage(`${expense.name} was added`, false);
        nameInput.focus();
        viewDate = new Date();
        updatePeriodBar();
        await reload();
    } catch (err) {
        showMessage(String(err), true);
    } finally {
        saving = false;
        submitButton.disabled = false;
    }
});

/* ---------- daily check limit: locked until "Edit limit" is clicked ---------- */

function setLimitError(problem: string | null): void {
    limitError.hidden = problem === null;
    limitError.textContent = problem ?? "";
    limitInput.classList.toggle("invalid", problem !== null);
}

/** `true`: the input is unlocked and Save / Cancel show. `false`: locked, only "Edit limit" shows. */
function setLimitEditing(editing: boolean): void {
    limitInput.disabled = !editing;
    editLimitButton.hidden = editing;
    saveLimitButton.hidden = !editing;
    cancelLimitButton.hidden = !editing;
    if (editing) {
        limitMessage.hidden = true;
        limitInput.focus();
        limitInput.select();
    } else {
        setLimitError(null);
    }
}

function cancelLimitEdit(): void {
    if (savingLimit) return;
    renderLimit();                 // forget whatever was typed
    setLimitEditing(false);
}

editLimitButton.addEventListener("click", () => setLimitEditing(true));
cancelLimitButton.addEventListener("click", cancelLimitEdit);

limitInput.addEventListener("input", () => filterAmount(limitInput));
limitInput.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape") {
        event.preventDefault();
        cancelLimitEdit();
    } else if (event.key === "Enter") {
        event.preventDefault();
        limitForm.requestSubmit();
    }
});

limitForm.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();
    if (savingLimit || limitInput.disabled) return;

    const limit = parseDecimal(limitInput.value);
    let problem: string | null = null;
    if (limit === null) problem = "Enter the daily check limit";
    else if (limit.lte(0)) problem = "The limit must be more than 0";
    else if (limit.gt(PRICE_MAX)) problem = "The limit is too large";
    else if (limit.decimalPlaces() > 2) problem = "Use no more than 2 decimal places";

    setLimitError(problem);
    if (problem || limit === null) return;

    savingLimit = true;
    saveLimitButton.disabled = true;
    cancelLimitButton.disabled = true;
    limitMessage.hidden = true;
    try {
        await updateDailyCheckLimit(limit.toFixed(2));
        dailyCheckLimit = limit;
        renderLimit();
        setLimitEditing(false);                      // saved: lock it again
        showLimitMessage("Daily check limit updated", false);
    } catch (err) {
        showLimitMessage(String(err), true);         // stay unlocked so it can be fixed
    } finally {
        savingLimit = false;
        saveLimitButton.disabled = false;
        cancelLimitButton.disabled = false;
    }
});

async function loadSettings(): Promise<void> {
    try {
        const settings = await getExpenseSettings();
        dailyCheckLimit = new Decimal(settings.daily_check_limit);
        renderLimit();
    } catch (err) {
        showLimitMessage(String(err), true);
    }
}

/* ---------- the nav bar: Day | Month ---------- */

/** Label and arrows of the nav bar. Works from `view` and `viewDate` alone, so it can run before data arrives. */
function updatePeriodBar(): void {
    if (view === "day") {
        const today = isToday(viewDate);
        periodLabel.textContent = today ? `Today, ${formatDay(viewDate)}` : formatDay(viewDate);
        nextButton.disabled = today;
        prevButton.setAttribute("aria-label", "Previous day");
        nextButton.setAttribute("aria-label", "Next day");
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
    formMessage.hidden = true;
    updatePeriodBar();
    void reload();
}

tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
        const next = tab.getAttribute("data-view") as View;
        if (next !== view) setView(next);
    });
});

prevButton.addEventListener("click", () => {
    formMessage.hidden = true;
    if (view === "day") {
        viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() - 1);
    } else {
        viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
    }
    updatePeriodBar();
    void reload();
});

nextButton.addEventListener("click", () => {
    if (nextButton.disabled) return;
    formMessage.hidden = true;
    if (view === "day") {
        viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() + 1);
    } else {
        const target = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
        viewDate = isThisMonth(target) ? new Date() : target;     // landing on this month means "today"
    }
    updatePeriodBar();
    void reload();
});

function reload(): Promise<void> {
    return view === "day" ? loadDay() : loadMonth();
}

/* ---------- table cells shared by both views ---------- */

/** "Item" cell: what it was for, and the note under it. */
function itemCell(row: HTMLTableRowElement, expense: ExpenseRow, extraLine: string | null): void {
    const cell = row.insertCell();
    const itemName = document.createElement("span");
    itemName.className = "item_name";
    itemName.textContent = expense.name;
    cell.appendChild(itemName);

    if (extraLine) {
        const meta = document.createElement("span");
        meta.className = "item_meta";
        meta.textContent = extraLine;
        cell.appendChild(meta);
    }
    if (expense.note) {
        const itemNote = document.createElement("span");
        itemNote.className = "item_note";
        itemNote.textContent = expense.note;
        itemNote.title = expense.note;
        cell.appendChild(itemNote);
    }
}

function textCell(row: HTMLTableRowElement, text: string | null, className = ""): void {
    const cell = row.insertCell();
    cell.className = className || (text ? "" : "muted_cell");
    cell.textContent = text ?? "—";
}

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

    totalSpent.textContent = formatMoney(new Decimal(day.total));
    expenseCount.textContent = plural(day.expenses.length);
    emptyMessage.hidden = day.expenses.length > 0;

    disarmDelete();
    expensesBody.innerHTML = "";
    day.expenses.forEach((expense) => {
        const row = expensesBody.insertRow();
        row.insertCell().textContent = expense.exp_time;

        // company and invoice number sit under the item name to keep this table narrow
        const supplier = [expense.company, expense.invoice_number ? `Invoice ${expense.invoice_number}` : null]
            .filter(Boolean).join(" · ");
        itemCell(row, expense, supplier || null);

        const byCell = row.insertCell();
        byCell.className = "by_cell";
        byCell.textContent = expense.added_by ?? "-";

        const paymentCell = row.insertCell();
        const paymentBadge = document.createElement("span");
        paymentBadge.className = `payment_badge ${expense.payment_method === "CHECK" ? "check" : "cash"}`;
        paymentBadge.textContent = expense.payment_method === "CHECK" ? "Check" : "Cash";
        paymentCell.appendChild(paymentBadge);
        if (expense.check_number) {
            const checkNo = document.createElement("span");
            checkNo.className = "check_no";
            checkNo.textContent = `No. ${expense.check_number}`;
            paymentCell.appendChild(checkNo);
        }

        textCell(row, expense.check_issued_date ? formatIsoDay(expense.check_issued_date) : null, "check_date");
        textCell(row, expense.check_due_date ? formatIsoDay(expense.check_due_date) : null, "check_date");

        const priceCell = row.insertCell();
        priceCell.className = "num";
        priceCell.textContent = formatMoney(new Decimal(expense.price));

        const actionCell = row.insertCell();
        if (today) actionCell.appendChild(deleteButton(expense.exp_id));
    });
}

/* ---------- the month ---------- */

async function loadMonth(): Promise<void> {
    const thisRequest = ++requestCounter;
    try {
        const month = await listExpensesMonth(toIso(viewDate));
        if (thisRequest !== requestCounter) return;
        renderMonth(month);
    } catch (err) {
        if (thisRequest === requestCounter) showMessage(String(err), true);
    }
}

function renderMonth(month: ExpensesMonth): void {
    monthTotal.textContent = formatMoney(new Decimal(month.total));
    monthCount.textContent = plural(month.expenses.length);
    monthEmpty.hidden = month.expenses.length > 0;

    monthBody.innerHTML = "";
    month.expenses.forEach((expense) => {
        const row = monthBody.insertRow();
        textCell(row, formatIsoDay(expense.exp_date), "check_date");
        itemCell(row, expense, null);
        textCell(row, expense.company);
        textCell(row, expense.invoice_number);

        const priceCell = row.insertCell();
        priceCell.className = "num";
        priceCell.textContent = formatMoney(new Decimal(expense.price));

        textCell(row, expense.check_number);
        textCell(row, expense.check_issued_date ? formatIsoDay(expense.check_issued_date) : null, "check_date");
        textCell(row, expense.check_due_date ? formatIsoDay(expense.check_due_date) : null, "check_date");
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
            armedTimer = window.setTimeout(disarmDelete, 4000);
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

/* ---------- start ---------- */

todayHint.textContent = `Recorded for today, ${formatDay(new Date())}, by ${user.full_name?.trim() || user.username}`;
setLimitEditing(false);
updatePeriodBar();
await loadSettings();
void loadDay();
