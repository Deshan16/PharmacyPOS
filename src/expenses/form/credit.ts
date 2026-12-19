/** The credit period field and its due-date hint. */

import { mustGet } from "../../utilities";
import { CREDIT_BILL, CREDIT_PERIOD_MAX } from "../constants";
import { addDays, formatDay } from "../format";

const creditInput = mustGet<HTMLInputElement>("#exp_credit");
const creditHint = mustGet<HTMLElement>("#credit_hint");

/** The credit period as a whole number of days, `null` when blank, `NaN` when it is not usable. */
export function creditDays(): number | null {
    const text = creditInput.value.trim();
    if (text === "") return null;
    if (!/^\d+$/.test(text)) return Number.NaN;
    const days = Number(text);
    return days > CREDIT_PERIOD_MAX ? Number.NaN : days;
}

/** Credit bills must have a company, an invoice number and a credit period; everything else may leave them out. */
export const isCreditBill = (name: string): boolean => name.trim() === CREDIT_BILL;

/** Shows "(optional)" next to the fields a credit bill requires only while they are optional. */
export function updateOptionalTags(name: string): void {
    const required = isCreditBill(name);
    document.querySelectorAll<HTMLElement>(".optional_tag").forEach((tag) => { tag.hidden = required; });
}

export function updateCreditHint(): void {
    const days = creditDays();
    creditHint.textContent = days === null || Number.isNaN(days)
        ? "Due date is today plus the credit period"
        : `Due date: ${formatDay(addDays(new Date(), days))}`;
}
