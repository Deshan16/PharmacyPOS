/** Reads the add-expense form into a `NewExpense`. */

import Decimal from "decimal.js";
import { formatMoney, mustGet } from "../../utilities";
import { CREDIT_PERIOD_MAX, NAME_MAX, PRICE_MAX } from "../constants";
import { setFieldError } from "../dom";
import { optionalText, parseDecimal, toIso } from "../format";
import type { NewExpense } from "../types";
import { allocatedTotal, readChecks } from "./alloc_rows";
import { creditDays, isCreditBill } from "./credit";

const nameInput = mustGet<HTMLInputElement>("#exp_name");
const nameError = mustGet<HTMLElement>("#err_name");
const billTypeInput = mustGet<HTMLSelectElement>("#exp_bill_type");
const billTypeError = mustGet<HTMLElement>("#err_bill_type");
const cashWhenInput = mustGet<HTMLSelectElement>("#exp_cash_when");
const payDateInput = mustGet<HTMLInputElement>("#exp_pay_date");
const payDateError = mustGet<HTMLElement>("#err_pay_date");
const priceInput = mustGet<HTMLInputElement>("#exp_price");
const priceError = mustGet<HTMLElement>("#err_price");
const creditInput = mustGet<HTMLInputElement>("#exp_credit");
const creditError = mustGet<HTMLElement>("#err_credit");
const paymentMethodInput = mustGet<HTMLSelectElement>("#exp_payment_method");
const allocError = mustGet<HTMLElement>("#err_alloc");
const addAllocButton = mustGet<HTMLButtonElement>("#add_alloc");
const noteInput = mustGet<HTMLTextAreaElement>("#exp_note");
const companyInput = mustGet<HTMLInputElement>("#exp_company");
const invoiceInput = mustGet<HTMLInputElement>("#exp_invoice");
const companyError = mustGet<HTMLElement>("#err_company");
const invoiceError = mustGet<HTMLElement>("#err_invoice");

function billTypeProblem(): string | null {
    return billTypeInput.value === "" ? "Select the bill type" : null;
}

function nameProblem(isOther: boolean, name: string): string | null {
    if (isOther && name === "") return "Enter the bill type";
    if (Array.from(name).length > NAME_MAX) return `The bill type is too long (${NAME_MAX} characters at most)`;
    return null;
}

/** A credit bill must say who it is from and which invoice it is. */
function requiredTextProblem(required: boolean, text: string, message: string): string | null {
    return required && optionalText(text) === null ? message : null;
}

function priceProblem(price: Decimal | null): string | null {
    if (price === null) return "Enter the amount";
    if (price.lte(0)) return "Amount must be more than 0";
    if (price.gt(PRICE_MAX)) return "Amount is too large";
    if (price.decimalPlaces() > 2) return "Use no more than 2 decimal places";
    return null;
}

/** Shows every problem in the form and focuses the first. Returns `null` if there is any. */
export function validateForm(): NewExpense | null {
    const isOther = billTypeInput.value === "OTHER";
    const name = isOther ? nameInput.value.trim() : billTypeInput.value;
    const price = parseDecimal(priceInput.value);
    const paymentMethod = paymentMethodInput.value as "CASH" | "CHECK";
    const credit = creditDays();
    const creditBill = isCreditBill(name);
    const payLater = paymentMethod === "CASH" && cashWhenInput.value === "LATER";

    const problems = {
        billType: billTypeProblem(),
        name: nameProblem(isOther, name),
        price: priceProblem(price),
        company: requiredTextProblem(creditBill, companyInput.value, "Enter the company"),
        invoice: requiredTextProblem(creditBill, invoiceInput.value, "Enter the invoice number"),
        credit: Number.isNaN(credit) ? `Use whole days, ${CREDIT_PERIOD_MAX} at most`
            : credit === null && creditBill ? "Enter the credit period in days" : null,
        payDate: payLater && (!payDateInput.value || payDateInput.value < toIso(new Date())) ? "Pick today or a later day" : null,
    };

    // Each check needs an amount and a day, and together they must not exceed the amount.
    const { checks, badInput } = paymentMethod === "CHECK" ? readChecks() : { checks: [], badInput: null };
    let allocProblem: string | null = null;
    if (badInput) allocProblem = "Each cheque needs an amount of more than 0, with no more than 2 decimal places";
    else if (paymentMethod === "CHECK" && price !== null && !problems.price && allocatedTotal().gt(price)) {
        allocProblem = `The cheques add up to more than ${formatMoney(price)} (now ${formatMoney(allocatedTotal())})`;
    }

    setFieldError(billTypeInput, billTypeError, problems.billType);
    setFieldError(payDateInput, payDateError, problems.payDate);
    setFieldError(nameInput, nameError, problems.name);
    setFieldError(companyInput, companyError, problems.company);
    setFieldError(invoiceInput, invoiceError, problems.invoice);
    setFieldError(priceInput, priceError, problems.price);
    setFieldError(creditInput, creditError, problems.credit);
    allocError.hidden = allocProblem === null;
    allocError.textContent = allocProblem ?? "";

    if (problems.billType) billTypeInput.focus();
    else if (problems.name) nameInput.focus();
    else if (problems.company) companyInput.focus();
    else if (problems.invoice) invoiceInput.focus();
    else if (problems.price) priceInput.focus();
    else if (problems.credit) creditInput.focus();
    else if (problems.payDate) payDateInput.focus();
    else if (allocProblem) (badInput ?? addAllocButton).focus();
    if (Object.values(problems).some(Boolean) || allocProblem || price === null) return null;

    return {
        name,
        price: price.toFixed(2),
        note: optionalText(noteInput.value),
        payment_method: paymentMethod,
        company: optionalText(companyInput.value),
        invoice_number: optionalText(invoiceInput.value),
        credit_period_days: credit,
        checks,
        cash_pay_date: payLater ? payDateInput.value : null,
    };
}
