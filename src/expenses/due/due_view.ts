/** The Cheque due tab: a month summary above the calendar. */

import { formatMoney, mustGet } from "../../utilities";
import type { DueCheck } from "../types";
import { chequeCount, renderCalendar, sumOf } from "./calendar";
import { showDueDay } from "./day_dialog";

const dueTotal = mustGet<HTMLElement>("#due_total");
const dueCount = mustGet<HTMLElement>("#due_count");
const dueCalendar = mustGet<HTMLElement>("#due_calendar");

export function renderDue(month: Date, checks: DueCheck[]): void {
    dueTotal.textContent = formatMoney(sumOf(checks));
    dueCount.textContent = chequeCount(checks.length);
    renderCalendar(dueCalendar, month, checks, showDueDay);
}
