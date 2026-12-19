/** The daily check limit: locked until "Edit limit" is clicked. */

import Decimal from "decimal.js";
import { formatMoney, mustGet } from "../utilities";
import { getExpenseSettings, updateDailyCheckLimit } from "./api";
import { PRICE_MAX } from "./constants";
import { filterAmount } from "./dom";
import { parseDecimal } from "./format";

const limitForm = mustGet<HTMLFormElement>("#limit_form");
const limitInput = mustGet<HTMLInputElement>("#daily_check_limit_input");
const limitDisplay = mustGet<HTMLElement>("#daily_check_limit_display");
const limitError = mustGet<HTMLElement>("#err_limit");
const limitMessage = mustGet<HTMLElement>("#limit_msg");
const editLimitButton = mustGet<HTMLButtonElement>("#edit_limit");
const saveLimitButton = mustGet<HTMLButtonElement>("#save_limit");
const cancelLimitButton = mustGet<HTMLButtonElement>("#cancel_limit");
const checkLimitHint = mustGet<HTMLElement>("#check_limit_hint");

let savingLimit = false;
let dailyCheckLimit = new Decimal("160000.00");

function showLimitMessage(text: string, isError: boolean): void {
    limitMessage.textContent = text;
    limitMessage.classList.toggle("error", isError);
    limitMessage.hidden = false;
}

function renderLimit(): void {
    limitDisplay.textContent = formatMoney(dailyCheckLimit);
    checkLimitHint.textContent = `Daily cheque limit: ${formatMoney(dailyCheckLimit)}`;
    limitInput.value = dailyCheckLimit.toFixed(2);
}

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

export async function loadSettings(): Promise<void> {
    try {
        const settings = await getExpenseSettings();
        dailyCheckLimit = new Decimal(settings.daily_check_limit);
        renderLimit();
    } catch (err) {
        showLimitMessage(String(err), true);
    }
}

/** Locks the field and wires up its buttons and keys. */
export function initDailyLimit(): void {
    setLimitEditing(false);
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
        if (limit === null) problem = "Enter the daily cheque limit";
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
            showLimitMessage("Daily cheque limit updated", false);
        } catch (err) {
            showLimitMessage(String(err), true);         // stay unlocked so it can be fixed
        } finally {
            savingLimit = false;
            saveLimitButton.disabled = false;
            cancelLimitButton.disabled = false;
        }
    });
}
