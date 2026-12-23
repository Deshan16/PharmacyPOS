/** The add-expense popup: opening, keyboard flow, showing fields and saving. */

import { mustGet } from "../../utilities";
import { addExpense } from "../api";
import { NOTE_MAX } from "../constants";
import { filterAmount, setFieldError } from "../dom";
import { addDays, toIso } from "../format";
import { clearAllocRows, ensureAllocRow, initAllocRows, updateAllocSummary } from "./alloc_rows";
import { creditDays, updateCreditHint, updateOptionalTags } from "./credit";
import { validateForm } from "./validate";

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
const priceInput = mustGet<HTMLInputElement>("#exp_price");
const priceError = mustGet<HTMLElement>("#err_price");
const creditInput = mustGet<HTMLInputElement>("#exp_credit");
const creditError = mustGet<HTMLElement>("#err_credit");
const companyInput = mustGet<HTMLInputElement>("#exp_company");
const companyError = mustGet<HTMLElement>("#err_company");
const invoiceInput = mustGet<HTMLInputElement>("#exp_invoice");
const invoiceError = mustGet<HTMLElement>("#err_invoice");
const paymentMethodInput = mustGet<HTMLSelectElement>("#exp_payment_method");
const checkFields = mustGet<HTMLDivElement>("#check_fields");
const allocError = mustGet<HTMLElement>("#err_alloc");
const noteInput = mustGet<HTMLTextAreaElement>("#exp_note");
const noteCount = mustGet<HTMLElement>("#note_count");
const nameError = mustGet<HTMLElement>("#err_name");
const formMessage = mustGet<HTMLParagraphElement>("#form_msg");
const submitButton = mustGet<HTMLButtonElement>("#submit_expense");
const expenseDialog = mustGet<HTMLDialogElement>("#expense_dialog");
const openExpenseButton = mustGet<HTMLButtonElement>("#open_expense");
const closeExpenseButton = mustGet<HTMLButtonElement>("#close_expense");

let saving = false;

function showMessage(text: string, isError: boolean): void {
    formMessage.textContent = text;
    formMessage.classList.toggle("error", isError);
    formMessage.hidden = false;
}

export function hideFormMessage(): void {
    formMessage.hidden = true;
}

/** The bill type as it will be saved: the typed name when "Other" is chosen. */
function chosenName(): string {
    return billTypeInput.value === "OTHER" ? nameInput.value : billTypeInput.value;
}

function refreshRequiredMarks(): void {
    updateOptionalTags(chosenName());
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
    [nameInput, priceInput, creditInput, companyInput, invoiceInput].forEach((input) => input.classList.remove("invalid"));
    [nameError, priceError, creditError, companyError, invoiceError].forEach((el) => { el.hidden = true; });
    updateOptionalTags("");
    noteCount.textContent = `0 / ${NOTE_MAX}`;
    updateCreditHint();
}

/** Enter must not submit the form: it moves to the next field instead. */
function focusNextField(current: HTMLElement): void {
    const fields = Array.from(form.querySelectorAll<HTMLElement>("input, select, textarea, #submit_expense"))
        .filter((el) => !el.closest("[hidden]") && !(el as HTMLInputElement).disabled);
    const next = fields[fields.indexOf(current) + 1];
    if (!next) return;
    next.focus();
    if (next instanceof HTMLInputElement && next.type === "text") next.select();
}

/** `onSaved` runs after an expense has been added. */
export function initExpenseForm(onSaved: () => Promise<void>): void {
    initAllocRows();
    openExpenseButton.addEventListener("click", () => {
        resetForm();
        expenseDialog.showModal();
        billTypeInput.focus();
    });
    closeExpenseButton.addEventListener("click", () => expenseDialog.close());
    // Close button, Escape key, or anything else that closes the popup: the next time it opens it is empty.
    expenseDialog.addEventListener("close", resetForm);

    companyInput.addEventListener("input", () => setFieldError(companyInput, companyError, null));
    invoiceInput.addEventListener("input", () => setFieldError(invoiceInput, invoiceError, null));
    // Someone who picks "Other" and types "Credit bill" gets the same rules as the real option.
    nameInput.addEventListener("input", refreshRequiredMarks);

    creditInput.addEventListener("input", () => {
        creditInput.value = creditInput.value.replace(/\D/g, "");
        setFieldError(creditInput, creditError, null);
        updateCreditHint();
    });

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
        if (isCheck) ensureAllocRow();
    });

    billTypeInput.addEventListener("change", () => {
        otherTypeField.hidden = billTypeInput.value !== "OTHER";
        setFieldError(billTypeInput, billTypeError, null);
        refreshRequiredMarks();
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
        let added = false;
        try {
            await addExpense(expense);
            added = true;
        } catch (err) {
            // Not saved: the popup stays open with the problem and everything the person typed.
            showMessage(String(err), true);
        } finally {
            saving = false;
            submitButton.disabled = false;
        }

        if (added) {
            expenseDialog.close();   // its "close" handler empties the form for next time
            await onSaved();         // shows today's list, with the new expense in it
        }
    });
}
