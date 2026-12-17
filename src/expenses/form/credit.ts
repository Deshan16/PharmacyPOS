/** The credit period field and its due-date hint. */

import { mustGet } from "../../utilities";
import { CREDIT_PERIOD_MAX } from "../constants";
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

export function updateCreditHint(): void {
    const days = creditDays();
    creditHint.textContent = days === null || Number.isNaN(days)
        ? "Due date is today plus the credit period"
        : `Due date: ${formatDay(addDays(new Date(), days))}`;
}
