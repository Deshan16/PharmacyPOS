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
}

interface ExpensesDay {
    date: string,
    total: string,
    expenses: ExpenseRow[],
}

interface ExpenseSettings {
    daily_check_limit: string,
}

const user = await requireUser();
if (!isAdmin(user)) {
    document.body.textContent = "Only an admin can manage expenses.";
    await new Promise<never>(() => {});
}

const form = mustGet<HTMLFormElement>("#expense_form");
const nameInput = mustGet<HTMLInputElement>("#exp_name");
const priceInput = mustGet<HTMLInputElement>("#exp_price");
const paymentMethodInput = mustGet<HTMLSelectElement>("#exp_payment_method");
const checkFields = mustGet<HTMLDivElement>("#check_fields");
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
const saveLimitButton = mustGet<HTMLButtonElement>("#save_limit");

const prevButton = mustGet<HTMLButtonElement>("#day_prev");
const nextButton = mustGet<HTMLButtonElement>("#day_next");
const dayLabel = mustGet<HTMLSpanElement>("#day_label");
const totalSpent = mustGet<HTMLElement>("#total_spent");
const expenseCount = mustGet<HTMLElement>("#expense_count");
const expensesBody = mustGet<HTMLTableSectionElement>("#expenses_body");
const emptyMessage = mustGet<HTMLElement>("#expenses_empty");

const NAME_MAX = 400;
const NOTE_MAX = 2000;
const PRICE_MAX = new Decimal("99999999.99");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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
const formatIsoDay = (value: string | null): string => {
    if (!value) return "—";
    const [year, month, day] = value.split("-").map(Number);
    return formatDay(new Date(year, month - 1, day));
};
const isToday = (d: Date): boolean => toIso(d) === toIso(new Date());

function parseDecimal(text: string): Decimal | null {
    try {
        return text.trim() === "" ? null : new Decimal(text);
    } catch {
        return null;
    }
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

    let nameProblem: string | null = null;
    if (name === "") nameProblem = "Enter what the money was spent on";
    else if (Array.from(name).length > NAME_MAX) nameProblem = `The name is too long (${NAME_MAX} characters at most)`;

    let priceProblem: string | null = null;
    if (price === null) priceProblem = "Enter the amount";
    else if (price.lte(0)) priceProblem = "Amount must be more than 0";
    else if (price.gt(PRICE_MAX)) priceProblem = "Amount is too large";

    let issuedProblem: string | null = null;
    let dueProblem: string | null = null;
    if (paymentMethod === "CHECK") {
        if (!issuedDateInput.value) issuedProblem = "Select the check issued date";
        if (!dueDateInput.value) dueProblem = "Select the check due date";
        else if (issuedDateInput.value && dueDateInput.value < issuedDateInput.value) dueProblem = "Due date cannot be before the issued date";
    }

    setFieldError(nameInput, nameError, nameProblem);
    setFieldError(priceInput, priceError, priceProblem);
    setFieldError(issuedDateInput, issuedDateError, issuedProblem);
    setFieldError(dueDateInput, dueDateError, dueProblem);

    if (nameProblem) nameInput.focus();
    else if (priceProblem) priceInput.focus();
    else if (issuedProblem) issuedDateInput.focus();
    else if (dueProblem) dueDateInput.focus();
    if (nameProblem || priceProblem || issuedProblem || dueProblem || price === null) return null;

    const note = noteInput.value.trim();
    return {
        name: name,
        price: price.toFixed(2),
        note: note === "" ? null : note,
        payment_method: paymentMethod,
        check_issued_date: paymentMethod === "CHECK" ? issuedDateInput.value : null,
        check_due_date: paymentMethod === "CHECK" ? dueDateInput.value : null,
    };
}

paymentMethodInput.addEventListener("change", () => {
    const isCheck = paymentMethodInput.value === "CHECK";
    checkFields.hidden = !isCheck;
    if (isCheck && !issuedDateInput.value) issuedDateInput.value = toIso(new Date());
    if (isCheck && !dueDateInput.value) dueDateInput.value = issuedDateInput.value;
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
        await loadDay();
    } catch (err) {
        showMessage(String(err), true);
    } finally {
        saving = false;
        submitButton.disabled = false;
    }
});

/* ---------- daily check limit ---------- */

limitInput.addEventListener("input", () => filterAmount(limitInput));

limitForm.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();
    if (savingLimit) return;

    const limit = parseDecimal(limitInput.value);
    let problem: string | null = null;
    if (limit === null) problem = "Enter the daily check limit";
    else if (limit.lte(0)) problem = "The limit must be more than 0";
    else if (limit.gt(PRICE_MAX)) problem = "The limit is too large";
    else if (limit.decimalPlaces() > 2) problem = "Use no more than 2 decimal places";

    limitError.hidden = problem === null;
    limitError.textContent = problem ?? "";
    limitInput.classList.toggle("invalid", problem !== null);
    if (problem || limit === null) return;

    savingLimit = true;
    saveLimitButton.disabled = true;
    limitMessage.hidden = true;
    try {
        await updateDailyCheckLimit(limit.toFixed(2));
        dailyCheckLimit = limit;
        renderLimit();
        showLimitMessage("Daily check limit updated", false);
    } catch (err) {
        showLimitMessage(String(err), true);
    } finally {
        savingLimit = false;
        saveLimitButton.disabled = false;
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
    nextButton.disabled = today;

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

        const paymentCell = row.insertCell();
        const paymentBadge = document.createElement("span");
        paymentBadge.className = `payment_badge ${expense.payment_method === "CHECK" ? "check" : "cash"}`;
        paymentBadge.textContent = expense.payment_method === "CHECK" ? "Check" : "Cash";
        paymentCell.appendChild(paymentBadge);

        const issuedCell = row.insertCell();
        issuedCell.className = "check_date";
        issuedCell.textContent = formatIsoDay(expense.check_issued_date);

        const dueCell = row.insertCell();
        dueCell.className = "check_date";
        dueCell.textContent = formatIsoDay(expense.check_due_date);

        const priceCell = row.insertCell();
        priceCell.className = "num";
        priceCell.textContent = formatMoney(new Decimal(expense.price));

        const actionCell = row.insertCell();
        if (today) actionCell.appendChild(deleteButton(expense.exp_id));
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

/* ---------- day navigation ---------- */

prevButton.addEventListener("click", () => {
    formMessage.hidden = true;
    viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() - 1);
    void loadDay();
});

nextButton.addEventListener("click", () => {
    if (isToday(viewDate)) return;
    formMessage.hidden = true;
    viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), viewDate.getDate() + 1);
    void loadDay();
});

await loadSettings();
void loadDay();
