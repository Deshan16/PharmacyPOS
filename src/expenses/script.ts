import Decimal from "decimal.js";
import { invoke } from "@tauri-apps/api/core";
import { isAdmin, requireUser } from "../auth";
import { inputFilter, mustGet } from "../utilities";

/** One planned check of a new expense: how much, and the day it is meant to be written. */
interface NewCheck {
    amount: string,
    planned_date: string,
}

interface NewExpense {
    name: string,
    price: string,
    note: string | null,
    payment_method: "CASH" | "CHECK",
    company: string | null,
    invoice_number: string | null,
    credit_period_days: number | null,
    checks: NewCheck[],
    /** Cash paid later: the agreed day. `null`: paid now. */
    cash_pay_date: string | null,
}

interface ExpenseCheck {
    check_id: number,
    exp_id: number,
    amount: string,
    /** The day this check is meant to be written, `YYYY-MM-DD`. */
    planned_date: string,
    /** `ALLOCATED`: planned, not written yet. `ISSUED`: written. */
    status: "ALLOCATED" | "ISSUED",
    check_number: string | null,
    issued_date: string | null,
    check_due_date: string | null,
    /** The day the written check was issued to the company; `null` while not issued. */
    handed_over_date: string | null,
}

interface ExpenseRow {
    exp_id: number,
    /** The bill type. */
    name: string,
    price: string,
    note: string | null,
    exp_time: string,
    added_by: string | null,
    payment_method: "CASH" | "CHECK",
    /** The day the expense was recorded, `YYYY-MM-DD`. */
    exp_date: string,
    company: string | null,
    invoice_number: string | null,
    credit_period_days: number | null,
    /** The day the expense was recorded plus the credit period. */
    due_date: string | null,
    /** The agreed day of a cash expense paid later. */
    cash_pay_date: string | null,
    /** The day that money was handed over; `null` while still owed. */
    cash_paid_date: string | null,
    checks: ExpenseCheck[],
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

/** One "amount + day to write it" row of the check allocation in the add-expense form. */
interface AllocRow {
    root: HTMLElement,
    amount: HTMLInputElement,
    date: HTMLInputElement,
}

/** The check being edited inline in an expanded expense: marking it written or issued, or moving its day. */
interface CheckEdit {
    checkId: number,
    mode: "issue" | "move" | "handover",
}

type View = "day" | "month";

const user = await requireUser();
if (!isAdmin(user)) {
    document.body.textContent = "Only an admin can manage expenses.";
    await new Promise<never>(() => {});
}

const form = mustGet<HTMLFormElement>("#expense_form");
const nameInput = mustGet<HTMLInputElement>("#exp_name");
const billTypeInput = mustGet<HTMLSelectElement>("#exp_bill_type");
const billTypeError = mustGet<HTMLElement>("#err_bill_type");
const otherTypeField = mustGet<HTMLElement>("#other_type_field");
const cashFields = mustGet<HTMLElement>("#cash_fields");
const cashWhenInput = mustGet<HTMLSelectElement>("#exp_cash_when");
const payDateField = mustGet<HTMLElement>("#pay_date_field");
const payDateInput = mustGet<HTMLInputElement>("#exp_pay_date");
const payDateError = mustGet<HTMLElement>("#err_pay_date");
const owedCard = mustGet<HTMLElement>("#owed_card");
const owedBody = mustGet<HTMLTableSectionElement>("#owed_body");
const owedTotal = mustGet<HTMLElement>("#owed_total");
const owedMessage = mustGet<HTMLParagraphElement>("#owed_msg");
const dayOwed = mustGet<HTMLElement>("#day_owed");
const monthOwed = mustGet<HTMLElement>("#month_owed");
const unallocCard = mustGet<HTMLElement>("#unalloc_card");
const unallocBody = mustGet<HTMLTableSectionElement>("#unalloc_body");
const unallocTotal = mustGet<HTMLElement>("#unalloc_total");
const rowMenu = mustGet<HTMLDivElement>("#row_menu");
const menuEdit = mustGet<HTMLButtonElement>("#menu_edit");
const menuRemove = mustGet<HTMLButtonElement>("#menu_remove");
const amountDialog = mustGet<HTMLDialogElement>("#amount_dialog");
const amountForm = mustGet<HTMLFormElement>("#amount_form");
const amountHint = mustGet<HTMLElement>("#amount_hint");
const newAmountInput = mustGet<HTMLInputElement>("#new_amount");
const amountMessage = mustGet<HTMLParagraphElement>("#amount_msg");
const amountCancel = mustGet<HTMLButtonElement>("#amount_cancel");
const companyInput = mustGet<HTMLInputElement>("#exp_company");
const invoiceInput = mustGet<HTMLInputElement>("#exp_invoice");
const priceInput = mustGet<HTMLInputElement>("#exp_price");
const creditInput = mustGet<HTMLInputElement>("#exp_credit");
const creditHint = mustGet<HTMLElement>("#credit_hint");
const creditError = mustGet<HTMLElement>("#err_credit");
const paymentMethodInput = mustGet<HTMLSelectElement>("#exp_payment_method");
const checkFields = mustGet<HTMLDivElement>("#check_fields");
const allocRowsBox = mustGet<HTMLDivElement>("#alloc_rows");
const allocSummary = mustGet<HTMLElement>("#alloc_summary");
const allocError = mustGet<HTMLElement>("#err_alloc");
const addAllocButton = mustGet<HTMLButtonElement>("#add_alloc");
const checkLimitHint = mustGet<HTMLElement>("#check_limit_hint");
const noteInput = mustGet<HTMLTextAreaElement>("#exp_note");
const noteCount = mustGet<HTMLElement>("#note_count");
const nameError = mustGet<HTMLElement>("#err_name");
const priceError = mustGet<HTMLElement>("#err_price");
const formMessage = mustGet<HTMLParagraphElement>("#form_msg");
const submitButton = mustGet<HTMLButtonElement>("#submit_expense");
const todayHint = mustGet<HTMLElement>("#today_hint");
const expenseDialog = mustGet<HTMLDialogElement>("#expense_dialog");
const openExpenseButton = mustGet<HTMLButtonElement>("#open_expense");
const closeExpenseButton = mustGet<HTMLButtonElement>("#close_expense");
const pageMessage = mustGet<HTMLParagraphElement>("#page_msg");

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
const expensesHint = mustGet<HTMLElement>("#expenses_hint");

const monthTotal = mustGet<HTMLElement>("#month_total");
const monthCount = mustGet<HTMLElement>("#month_count");
const monthBody = mustGet<HTMLTableSectionElement>("#month_body");
const monthEmpty = mustGet<HTMLElement>("#month_empty");

const NOTE_MAX = 2000;
const NAME_MAX = 400;
const CHECK_NUMBER_MAX = 30;
const CREDIT_PERIOD_MAX = 3650;
const CHECKS_MAX = 50;
const PRICE_MAX = new Decimal("99999999.99");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

let view: View = "day";
/** The day shown in the Day view; the Month view shows the month that contains it. */
let viewDate = new Date();
let requestCounter = 0;
let saving = false;
let savingLimit = false;
let dailyCheckLimit = new Decimal("160000.00");

/** The rows of the check allocation in the add-expense form. */
const allocRows: AllocRow[] = [];
/** Expenses whose details are open. Kept across reloads so an edit does not collapse the row. */
const expandedIds = new Set<number>();
/** The check being edited inline right now (only one at a time). */
let checkEdit: CheckEdit | null = null;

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

function issueExpenseCheck(checkId: number, checkNumber: string, issuedDate: string, checkDueDate: string | null): Promise<void> {
    return invoke("issue_expense_check", { checkId: checkId, checkNumber: checkNumber, issuedDate: issuedDate, checkDueDate: checkDueDate });
}

function handOverExpenseCheck(checkId: number, handedOverDate: string): Promise<void> {
    return invoke("hand_over_expense_check", { checkId: checkId, handedOverDate: handedOverDate });
}

function rescheduleExpenseCheck(checkId: number, plannedDate: string): Promise<void> {
    return invoke("reschedule_expense_check", { checkId: checkId, plannedDate: plannedDate });
}

function listUnpaidCash(): Promise<ExpenseRow[]> {
    return invoke<ExpenseRow[]>("list_unpaid_cash");
}

function payCashExpense(expId: number, paidDate: string): Promise<void> {
    return invoke("pay_cash_expense", { expId: expId, paidDate: paidDate });
}

function rescheduleCashExpense(expId: number, payDate: string): Promise<void> {
    return invoke("reschedule_cash_expense", { expId: expId, payDate: payDate });
}

function listUnallocatedChecks(): Promise<ExpenseRow[]> {
    return invoke<ExpenseRow[]>("list_unallocated_checks");
}

function addExpenseCheck(expId: number, amount: string, plannedDate: string): Promise<void> {
    return invoke("add_expense_check", { expId: expId, amount: amount, plannedDate: plannedDate });
}

function editExpenseAmount(expId: number, amount: string): Promise<void> {
    return invoke("edit_expense_amount", { expId: expId, amount: amount });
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
const addDays = (d: Date, days: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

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

function setFieldError(input: HTMLInputElement | HTMLSelectElement, errorEl: HTMLElement, message: string | null): void {
    errorEl.hidden = message === null;
    errorEl.textContent = message ?? "";
    input.classList.toggle("invalid", message !== null);
}

function showMessage(text: string, isError: boolean): void {
    formMessage.textContent = text;
    formMessage.classList.toggle("error", isError);
    formMessage.hidden = false;
}

function showPageError(text: string): void {
    pageMessage.textContent = text;
    pageMessage.hidden = false;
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

/* ---------- credit period and due date ---------- */

/** The credit period as a whole number of days, `null` when blank, `NaN` when it is not usable. */
function creditDays(): number | null {
    const text = creditInput.value.trim();
    if (text === "") return null;
    if (!/^\d+$/.test(text)) return Number.NaN;
    const days = Number(text);
    return days > CREDIT_PERIOD_MAX ? Number.NaN : days;
}

function updateCreditHint(): void {
    const days = creditDays();
    creditHint.textContent = days === null || Number.isNaN(days)
        ? "Due date is today plus the credit period"
        : `Due date: ${formatDay(addDays(new Date(), days))}`;
}

creditInput.addEventListener("input", () => {
    creditInput.value = creditInput.value.replace(/\D/g, "");
    setFieldError(creditInput, creditError, null);
    updateCreditHint();
});

/* ---------- check allocation: how the amount is split into checks ---------- */

function allocatedTotal(): Decimal {
    return allocRows.reduce((sum, row) => {
        const amount = parseDecimal(row.amount.value);
        return amount !== null && amount.gt(0) ? sum.plus(amount) : sum;
    }, new Decimal(0));
}

function updateAllocSummary(): void {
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
    removeButton.setAttribute("aria-label", "Remove this check");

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

function clearAllocRows(): void {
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

addAllocButton.addEventListener("click", addNextAllocRow);

/* ---------- the form ---------- */

function validateForm(): NewExpense | null {
    const isOther = billTypeInput.value === "OTHER";
    const name = isOther ? nameInput.value.trim() : billTypeInput.value;
    const price = parseDecimal(priceInput.value);
    const paymentMethod = paymentMethodInput.value as "CASH" | "CHECK";
    const credit = creditDays();

    const billTypeProblem = billTypeInput.value === "" ? "Select the bill type" : null;
    let nameProblem: string | null = null;
    if (isOther && name === "") nameProblem = "Enter the bill type";
    else if (Array.from(name).length > NAME_MAX) nameProblem = `The bill type is too long (${NAME_MAX} characters at most)`;

    let priceProblem: string | null = null;
    if (price === null) priceProblem = "Enter the amount";
    else if (price.lte(0)) priceProblem = "Amount must be more than 0";
    else if (price.gt(PRICE_MAX)) priceProblem = "Amount is too large";
    else if (price.decimalPlaces() > 2) priceProblem = "Use no more than 2 decimal places";

    let creditProblem: string | null = null;
    if (credit !== null && Number.isNaN(credit)) creditProblem = `Use whole days, ${CREDIT_PERIOD_MAX} at most`;

    // the checks: each one needs an amount and a day, and together they must equal the amount
    let allocProblem: string | null = null;
    let firstBadAllocInput: HTMLInputElement | null = null;
    const checks: NewCheck[] = [];
    if (paymentMethod === "CHECK") {
        const today = toIso(new Date());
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
            if (amountBad && !firstBadAllocInput) firstBadAllocInput = row.amount;
            if (dateBad && !firstBadAllocInput) firstBadAllocInput = row.date;
            if (!amountBad && !dateBad && amount !== null) checks.push({ amount: amount.toFixed(2), planned_date: row.date.value });
        }
        if (firstBadAllocInput) allocProblem = "Each check needs an amount and a day that is today or later";
        else if (price !== null && !priceProblem && allocatedTotal().gt(price)) {
            allocProblem = `The checks add up to more than ${formatMoney(price)} (now ${formatMoney(allocatedTotal())})`;
        }
    }

    const payLater = paymentMethod === "CASH" && cashWhenInput.value === "LATER";
    const payDateProblem = payLater && (!payDateInput.value || payDateInput.value < toIso(new Date()))
        ? "Pick today or a later day" : null;

    setFieldError(billTypeInput, billTypeError, billTypeProblem);
    setFieldError(payDateInput, payDateError, payDateProblem);
    setFieldError(nameInput, nameError, nameProblem);
    setFieldError(priceInput, priceError, priceProblem);
    setFieldError(creditInput, creditError, creditProblem);
    allocError.hidden = allocProblem === null;
    allocError.textContent = allocProblem ?? "";

    if (billTypeProblem) billTypeInput.focus();
    else if (nameProblem) nameInput.focus();
    else if (priceProblem) priceInput.focus();
    else if (creditProblem) creditInput.focus();
    else if (payDateProblem) payDateInput.focus();
    else if (allocProblem) (firstBadAllocInput ?? addAllocButton).focus();
    if (billTypeProblem || payDateProblem || nameProblem || priceProblem || creditProblem || allocProblem || price === null) return null;

    return {
        name: name,
        price: price.toFixed(2),
        note: optionalText(noteInput.value),
        payment_method: paymentMethod,
        company: optionalText(companyInput.value),
        invoice_number: optionalText(invoiceInput.value),
        credit_period_days: credit,
        checks: paymentMethod === "CHECK" ? checks : [],
        cash_pay_date: payLater ? payDateInput.value : null,
    };
}

/** Puts the form back exactly as it is when first opened. */
function resetForm(): void {
    form.reset();
    clearAllocRows();
    checkFields.hidden = true;
    otherTypeField.hidden = true;
    cashFields.hidden = false;
    payDateField.hidden = true;
    setFieldError(billTypeInput, billTypeError, null);
    setFieldError(payDateInput, payDateError, null);
    formMessage.hidden = true;
    [nameInput, priceInput, creditInput].forEach((input) => input.classList.remove("invalid"));
    [nameError, priceError, creditError].forEach((el) => { el.hidden = true; });
    noteCount.textContent = `0 / ${NOTE_MAX}`;
    updateCreditHint();
}

/* ---------- the add-expense popup ---------- */

openExpenseButton.addEventListener("click", () => {
    resetForm();
    expenseDialog.showModal();
    billTypeInput.focus();
});
closeExpenseButton.addEventListener("click", () => expenseDialog.close());
// Close button, Escape key, or anything else that closes the popup: the next time it opens it is empty.
expenseDialog.addEventListener("close", resetForm);

/** Enter must not submit the form: it moves to the next field instead. */
function focusNextField(current: HTMLElement): void {
    const fields = Array.from(form.querySelectorAll<HTMLElement>("input, select, textarea, #submit_expense"))
        .filter((el) => !el.closest("[hidden]") && !(el as HTMLInputElement).disabled);
    const next = fields[fields.indexOf(current) + 1];
    if (!next) return;
    next.focus();
    if (next instanceof HTMLInputElement && next.type === "text") next.select();
}

form.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.isComposing) return;
    const target = event.target as HTMLElement;
    if (target instanceof HTMLTextAreaElement) return;   // a new line in the note
    if (target instanceof HTMLButtonElement) return;     // Enter on a button presses that button
    event.preventDefault();
    focusNextField(target);
});

paymentMethodInput.addEventListener("change", () => {
    const isCheck = paymentMethodInput.value === "CHECK";
    checkFields.hidden = !isCheck;
    cashFields.hidden = isCheck;
    allocError.hidden = true;
    if (isCheck && allocRows.length === 0) {
        addAllocRow("", toIso(new Date()));
    }
});

billTypeInput.addEventListener("change", () => {
    otherTypeField.hidden = billTypeInput.value !== "OTHER";
    setFieldError(billTypeInput, billTypeError, null);
    if (!otherTypeField.hidden) nameInput.focus();
});

cashWhenInput.addEventListener("change", () => {
    payDateField.hidden = cashWhenInput.value !== "LATER";
    setFieldError(payDateInput, payDateError, null);
    if (payDateField.hidden) return;
    const today = toIso(new Date());
    payDateInput.min = today;
    // Start from the credit period if one was typed, otherwise tomorrow.
    const days = creditDays();
    payDateInput.value = toIso(addDays(new Date(), days === null || Number.isNaN(days) ? 1 : days));
});

payDateInput.addEventListener("input", () => setFieldError(payDateInput, payDateError, null));

form.addEventListener("input", () => {
    formMessage.hidden = true;
    setFieldError(nameInput, nameError, null);
    setFieldError(priceInput, priceError, null);
    noteCount.textContent = `${Array.from(noteInput.value).length} / ${NOTE_MAX}`;
});

priceInput.addEventListener("input", () => {
    filterAmount(priceInput);
    updateAllocSummary();
});

form.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving) return;

    const expense = validateForm();
    if (!expense) return;

    saving = true;
    submitButton.disabled = true;
    try {
        await addExpense(expense);
        resetForm();
        showMessage(`${expense.name} was added`, false);
        billTypeInput.focus();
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
    checkEdit = null;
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
    checkEdit = null;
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
    checkEdit = null;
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
    pageMessage.hidden = true;
    return view === "day" ? loadDay() : loadMonth();
}

/* ---------- table cells ---------- */

function textCell(row: HTMLTableRowElement, text: string | null, className = ""): HTMLTableCellElement {
    const cell = row.insertCell();
    cell.className = className || (text ? "" : "muted_cell");
    cell.textContent = text ?? "—";
    return cell;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
}

/** What to show next to a check expense's name: how many of its checks are written. */
function checkProgress(expense: ExpenseRow): { text: string, level: "todo" | "partial" | "done" } | null {
    if (expense.payment_method !== "CHECK") return null;
    const total = expense.checks.length;
    const written = expense.checks.filter((c) => c.status === "ISSUED").length;
    if (total === 0) return null;
    if (written === total && unallocated(expense).gt(0)) return { text: `${written} written`, level: "partial" };
    if (written === 0) return { text: total > 1 ? `${total} checks to write` : "Check to write", level: "todo" };
    if (written < total) return { text: `${written} of ${total} checks written`, level: "partial" };
    const issued = expense.checks.filter((c) => c.handed_over_date !== null).length;
    if (issued === total) return { text: total > 1 ? "All checks issued" : "Check issued", level: "done" };
    if (issued > 0) return { text: `${issued} of ${total} checks issued`, level: "partial" };
    return { text: total > 1 ? "All checks written" : "Check written", level: "partial" };
}

/** How much of a check expense has no check yet. */
function unallocated(expense: ExpenseRow): Decimal {
    if (expense.payment_method !== "CHECK") return new Decimal(0);
    return expense.checks.reduce((left, c) => left.minus(new Decimal(c.amount)), new Decimal(expense.price));
}

/** The "Bill type" cell: an arrow that shows the row opens, the name, and the check progress. */
function billTypeCell(row: HTMLTableRowElement, expense: ExpenseRow): void {
    const cell = row.insertCell();
    const line = element("div", "bill_line");
    line.appendChild(element("span", "row_arrow", "›"));
    line.appendChild(element("span", "item_name", expense.name));
    const progress = checkProgress(expense);
    if (expense.cash_pay_date) {
        line.appendChild(expense.cash_paid_date
            ? element("span", "pill pill_done", "Cash paid")
            : element("span", "pill pill_todo", "Cash to pay"));
    }
    if (progress) line.appendChild(element("span", `pill pill_${progress.level}`, progress.text));
    const left = unallocated(expense);
    if (left.gt(0)) line.appendChild(element("span", "pill pill_todo", `${formatMoney(left)} to allocate`));
    cell.appendChild(line);
}

/** Both tables list the same columns, so they cannot drift apart. */
function expenseCells(row: HTMLTableRowElement, expense: ExpenseRow): void {
    textCell(row, formatIsoDay(expense.exp_date), "check_date");
    billTypeCell(row, expense);
    textCell(row, expense.invoice_number);

    const priceCell = row.insertCell();
    priceCell.className = "num";
    priceCell.textContent = formatMoney(new Decimal(expense.price));

    const dueOrPay = expense.cash_pay_date ?? expense.due_date;
    textCell(row, dueOrPay ? formatIsoDay(dueOrPay) : null, "check_date");
}

/* ---------- the expanded details of an expense ---------- */

function detailItem(list: HTMLElement, label: string, value: string | null): void {
    const item = element("div", "detail_item");
    item.appendChild(element("span", "detail_label", label));
    item.appendChild(element("span", value ? "detail_value" : "detail_value muted_cell", value ?? "—"));
    list.appendChild(item);
}

function buildDetails(expense: ExpenseRow, onChange: () => Promise<void>): HTMLElement {
    const box = element("div", "detail_box");

    const list = element("div", "detail_list");
    detailItem(list, "Paid by", expense.payment_method === "CHECK" ? "Check" : "Cash");
    if (expense.cash_pay_date) {
        detailItem(list, "Pay on", formatIsoDay(expense.cash_pay_date));
        detailItem(list, "Paid on", expense.cash_paid_date ? formatIsoDay(expense.cash_paid_date) : "Not paid yet");
    }
    detailItem(list, "Company", expense.company);
    detailItem(list, "Credit period", expense.credit_period_days === null ? null : `${expense.credit_period_days} day${expense.credit_period_days === 1 ? "" : "s"}`);
    detailItem(list, "Recorded", `${formatIsoDay(expense.exp_date)}, ${expense.exp_time}${expense.added_by ? ` by ${expense.added_by}` : ""}`);
    box.appendChild(list);

    if (expense.note) {
        const note = element("div", "detail_item detail_note");
        note.appendChild(element("span", "detail_label", "Note"));
        note.appendChild(element("span", "detail_value", expense.note));
        box.appendChild(note);
    }

    if (expense.payment_method === "CHECK") {
        const checksBox = element("div", "checks_box");
        box.appendChild(checksBox);
        renderChecks(checksBox, expense, onChange);
    }
    return box;
}

function statusPill(check: ExpenseCheck): HTMLElement {
    if (check.handed_over_date) return element("span", "pill pill_done", "Issued");
    return check.status === "ISSUED"
        ? element("span", "pill pill_partial", "Written")
        : element("span", "pill pill_todo", "To write");
}

function smallButton(text: string, primary = false): HTMLButtonElement {
    const button = element("button", primary ? "btn btn_primary small_btn" : "btn small_btn", text);
    button.type = "button";
    return button;
}

function inlineInput(type: "text" | "date", value: string): HTMLInputElement {
    const input = element("input", "inline_input");
    input.type = type;
    input.value = value;
    return input;
}

/** An "+ Add check" button that turns into amount + day boxes. */
function addCheckControl(expense: ExpenseRow, onChange: () => Promise<void>): HTMLElement {
    const box = element("div", "add_check_form");
    const showButton = (): void => {
        const open = smallButton("+ Add check", true);
        open.addEventListener("click", showForm);
        box.replaceChildren(open);
    };
    const showForm = (): void => {
        const amount = inlineInput("text", "");
        amount.inputMode = "decimal";
        amount.placeholder = `Up to ${unallocated(expense).toFixed(2)}`;
        amount.setAttribute("aria-label", "Check amount");
        amount.addEventListener("input", () => filterAmount(amount));
        const day = inlineInput("date", toIso(new Date()));
        day.min = toIso(new Date());
        day.setAttribute("aria-label", "Day to write it");
        const save = smallButton("Save check", true);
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

/** The table of an expense's checks, with "Mark written" / "Move day" before writing and "Mark issued" after. */
function renderChecks(box: HTMLElement, expense: ExpenseRow, onChange: () => Promise<void>): void {
    box.innerHTML = "";

    const written = expense.checks.filter((c) => c.status === "ISSUED")
        .reduce((sum, c) => sum.plus(new Decimal(c.amount)), new Decimal(0));
    const head = element("div", "checks_head");
    head.appendChild(element("span", "detail_label", "Checks"));
    head.appendChild(element("small", "check_limit_hint", `${formatMoney(written)} of ${formatMoney(new Decimal(expense.price))} written`));
    box.appendChild(head);
    if (unallocated(expense).gt(0)) box.appendChild(addCheckControl(expense, onChange));

    if (expense.checks.length === 0) {
        box.appendChild(element("p", "check_limit_hint", "No checks allocated yet."));
        return;
    }

    const message = element("p", "form_msg error", "");
    message.hidden = true;

    const wrap = element("div", "checks_scroll");
    const table = element("table", "checks_table");
    const headRow = table.createTHead().insertRow();
    ["Amount", "Status", "Write on", "Check no.", "Written on", "Check due", "Issued on", ""].forEach((title, index) => {
        const th = element("th", index === 0 ? "num" : "", title);
        headRow.appendChild(th);
    });
    const body = table.createTBody();

    for (const check of expense.checks) {
        const row = body.insertRow();
        const editing = checkEdit !== null && checkEdit.checkId === check.check_id ? checkEdit.mode : null;

        const amountCell = row.insertCell();
        amountCell.className = "num";
        amountCell.textContent = formatMoney(new Decimal(check.amount));
        row.insertCell().appendChild(statusPill(check));

        // "Write on": the planned day, or a date box while moving the check
        const plannedCell = row.insertCell();
        let moveInput: HTMLInputElement | null = null;
        if (editing === "move") {
            moveInput = inlineInput("date", check.planned_date);
            moveInput.min = toIso(new Date());
            plannedCell.appendChild(moveInput);
        } else {
            plannedCell.className = "check_date";
            plannedCell.textContent = formatIsoDay(check.planned_date);
        }

        // "Check no.", "Written on", "Check due": filled in when written, boxes while marking it written
        let numberInput: HTMLInputElement | null = null;
        let writtenInput: HTMLInputElement | null = null;
        let dueInput: HTMLInputElement | null = null;
        if (editing === "issue") {
            numberInput = inlineInput("text", "");
            numberInput.maxLength = CHECK_NUMBER_MAX;
            numberInput.placeholder = "e.g. 004512";
            writtenInput = inlineInput("date", toIso(new Date()));
            writtenInput.max = toIso(new Date());
            dueInput = inlineInput("date", "");
            row.insertCell().appendChild(numberInput);
            row.insertCell().appendChild(writtenInput);
            row.insertCell().appendChild(dueInput);
        } else {
            textCell(row, check.check_number);
            textCell(row, check.issued_date ? formatIsoDay(check.issued_date) : null, "check_date");
            textCell(row, check.check_due_date ? formatIsoDay(check.check_due_date) : null, "check_date");
        }

        // "Issued on": a date box while marking it issued
        let handOverInput: HTMLInputElement | null = null;
        if (editing === "handover") {
            handOverInput = inlineInput("date", toIso(new Date()));
            handOverInput.min = check.issued_date ?? "";
            handOverInput.max = toIso(new Date());
            handOverInput.setAttribute("aria-label", "Day it was issued");
            row.insertCell().appendChild(handOverInput);
        } else {
            textCell(row, check.handed_over_date ? formatIsoDay(check.handed_over_date) : null, "check_date");
        }

        const actions = row.insertCell();
        actions.className = "check_actions";
        const rerender = (): void => renderChecks(box, expense, onChange);
        const fail = (err: unknown): void => {
            message.textContent = String(err);
            message.hidden = false;
        };

        if (check.handed_over_date) continue;   // issued: nothing left to do

        if (editing === null && check.status === "ISSUED") {
            const handOverButton = smallButton("Mark issued", true);
            handOverButton.addEventListener("click", () => {
                checkEdit = { checkId: check.check_id, mode: "handover" };
                rerender();
            });
            actions.append(handOverButton);
            continue;
        }

        if (editing === null) {
            const markButton = smallButton("Mark written", true);
            markButton.addEventListener("click", () => {
                checkEdit = { checkId: check.check_id, mode: "issue" };
                rerender();
            });
            const moveButton = smallButton("Move day");
            moveButton.addEventListener("click", () => {
                checkEdit = { checkId: check.check_id, mode: "move" };
                rerender();
            });
            actions.append(markButton, moveButton);
            continue;
        }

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
                if (editing === "issue" && numberInput && writtenInput && dueInput) {
                    const number = numberInput.value.trim();
                    if (number === "") { numberInput.classList.add("invalid"); numberInput.focus(); return fail("Enter the check number"); }
                    if (!writtenInput.value) { writtenInput.classList.add("invalid"); return fail("Select the day the check was written"); }
                    if (dueInput.value && dueInput.value < writtenInput.value) { dueInput.classList.add("invalid"); return fail("The check due date cannot be before the day it was written"); }
                    saveButton.disabled = true;
                    await issueExpenseCheck(check.check_id, number, writtenInput.value, dueInput.value || null);
                } else if (editing === "handover" && handOverInput) {
                    const day = handOverInput.value;
                    if (!day || day > toIso(new Date()) || (check.issued_date && day < check.issued_date)) {
                        handOverInput.classList.add("invalid");
                        return fail("Pick a day from when the check was written up to today");
                    }
                    saveButton.disabled = true;
                    await handOverExpenseCheck(check.check_id, day);
                } else if (editing === "move" && moveInput) {
                    if (!moveInput.value || moveInput.value < toIso(new Date())) { moveInput.classList.add("invalid"); return fail("Pick today or a later day"); }
                    saveButton.disabled = true;
                    await rescheduleExpenseCheck(check.check_id, moveInput.value);
                }
                checkEdit = null;
                await onChange();
            } catch (err) {
                saveButton.disabled = false;
                fail(err);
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
        (numberInput ?? moveInput ?? handOverInput)?.focus();
    }

    wrap.appendChild(table);
    box.appendChild(wrap);
    box.appendChild(message);
}

/* ---------- the rows of both tables ---------- */

function setExpanded(row: HTMLTableRowElement, detail: HTMLTableRowElement, expId: number, open: boolean): void {
    if (open) expandedIds.add(expId); else expandedIds.delete(expId);
    row.classList.toggle("open", open);
    row.setAttribute("aria-expanded", String(open));
    detail.hidden = !open;
}

/**
 * Fills a table body. Each expense is a clickable row followed by a hidden details row that opens
 * under it and lists the checks.
 */
function renderExpenseRows(body: HTMLTableSectionElement, expenses: ExpenseRow[], withMenu: boolean): void {
    closeMenu();
    body.innerHTML = "";
    const columns = withMenu ? 6 : 5;

    expenses.forEach((expense) => {
        const row = body.insertRow();
        row.className = "expense_row";
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        expenseCells(row, expense);
        if (withMenu) row.insertCell().appendChild(menuButton(expense));

        const detail = body.insertRow();
        detail.className = "detail_row";
        const detailCell = detail.insertCell();
        detailCell.colSpan = columns;
        detailCell.appendChild(buildDetails(expense, reload));

        setExpanded(row, detail, expense.exp_id, expandedIds.has(expense.exp_id));

        row.addEventListener("click", (event: MouseEvent) => {
            if ((event.target as HTMLElement).closest("button")) return;
            setExpanded(row, detail, expense.exp_id, !expandedIds.has(expense.exp_id));
        });
        row.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.target !== row || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            setExpanded(row, detail, expense.exp_id, !expandedIds.has(expense.exp_id));
        });
    });
}

/* ---------- cash still owed ---------- */

function owedSum(expenses: ExpenseRow[]): Decimal {
    return expenses.filter((e) => e.cash_pay_date && !e.cash_paid_date)
        .reduce((sum, e) => sum.plus(new Decimal(e.price)), new Decimal(0));
}

/** Says how much of a period's total has not actually been paid yet. */
function renderOwedNote(note: HTMLElement, expenses: ExpenseRow[]): void {
    const owed = owedSum(expenses);
    note.hidden = owed.isZero();
    note.textContent = `The total includes ${formatMoney(owed)} in cash not paid yet.`;
}

function renderOwed(expenses: ExpenseRow[]): void {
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
                    await reload();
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

/* ---------- check expenses with money still to allocate ---------- */

function renderUnallocated(expenses: ExpenseRow[]): void {
    unallocCard.hidden = expenses.length === 0;
    unallocTotal.textContent = `${formatMoney(expenses.reduce((sum, e) => sum.plus(unallocated(e)), new Decimal(0)))} left`;
    unallocBody.innerHTML = "";
    for (const expense of expenses) {
        const row = unallocBody.insertRow();
        textCell(row, formatIsoDay(expense.exp_date), "check_date");
        textCell(row, expense.name);
        textCell(row, expense.company);
        textCell(row, formatMoney(new Decimal(expense.price)), "num");
        textCell(row, formatMoney(unallocated(expense)), "num");
        const actions = row.insertCell();
        actions.className = "check_actions";
        actions.appendChild(addCheckControl(expense, reload));
    }
}

/* ---------- the day ---------- */

async function loadDay(): Promise<void> {
    const thisRequest = ++requestCounter;
    try {
        const [day, owed, toAllocate] = await Promise.all([listExpenses(toIso(viewDate)), listUnpaidCash(), listUnallocatedChecks()]);
        if (thisRequest !== requestCounter) return;
        renderDay(day);
        renderOwed(owed);
        renderUnallocated(toAllocate);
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
    renderExpenseRows(expensesBody, day.expenses, true);
}

/* ---------- the month ---------- */

async function loadMonth(): Promise<void> {
    const thisRequest = ++requestCounter;
    try {
        const month = await listExpensesMonth(toIso(viewDate));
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
    renderExpenseRows(monthBody, month.expenses, false);
}

/* ---------- the three-dot menu of an expense: edit amount, remove ---------- */

let menuExpense: ExpenseRow | null = null;
let menuOpener: HTMLButtonElement | null = null;

function closeMenu(): void {
    rowMenu.hidden = true;
    menuOpener?.setAttribute("aria-expanded", "false");
    menuExpense = null;
    menuOpener = null;
}

function menuButton(expense: ExpenseRow): HTMLButtonElement {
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
        expandedIds.delete(expId);
        await reload();
    } catch (err) {
        showPageError(String(err));
    }
});

let editingExpId = 0;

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
        await reload();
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

/* ---------- start ---------- */

todayHint.textContent = `Recorded for today, ${formatDay(new Date())}, by ${user.full_name?.trim() || user.username}`;
setLimitEditing(false);
updatePeriodBar();
updateCreditHint();
await loadSettings();
void loadDay();
