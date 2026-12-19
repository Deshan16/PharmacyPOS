/** The month calendar: each day shows how much is due and how many cheques. */

import Decimal from "decimal.js";
import { formatMoney } from "../../utilities";
import { element } from "../dom";
import { formatIsoDay, isToday, toIso } from "../format";
import type { DueCheck } from "../types";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** 0 = Sunday, 1 = Monday. The week the calendar starts on. */
const FIRST_WEEKDAY = 1;

export const sumOf = (checks: DueCheck[]): Decimal =>
    checks.reduce((sum, c) => sum.plus(new Decimal(c.amount)), new Decimal(0));

export const chequeCount = (count: number): string => `${count} cheque${count === 1 ? "" : "s"}`;

function groupByDay(checks: DueCheck[]): Map<string, DueCheck[]> {
    const days = new Map<string, DueCheck[]>();
    for (const check of checks) {
        const list = days.get(check.check_due_date) ?? [];
        list.push(check);
        days.set(check.check_due_date, list);
    }
    return days;
}

function dayCell(date: Date, checks: DueCheck[] | undefined, onPick: (day: string, checks: DueCheck[]) => void): HTMLElement {
    const iso = toIso(date);
    const today = isToday(date) ? " today" : "";
    if (!checks) {
        const cell = element("div", `cal_day${today}`);
        cell.appendChild(element("span", "cal_num", String(date.getDate())));
        return cell;
    }

    const total = formatMoney(sumOf(checks));
    const cell = element("button", `cal_day has_checks${today}`);
    cell.type = "button";
    cell.setAttribute("aria-label", `${formatIsoDay(iso)}: ${chequeCount(checks.length)}, ${total}`);
    cell.append(
        element("span", "cal_num", String(date.getDate())),
        element("span", "cal_amount", total),
        element("span", "cal_count", chequeCount(checks.length)),
    );
    cell.addEventListener("click", () => onPick(iso, checks));
    return cell;
}

/** Draws the whole month of `month` (any day in it). Days with cheques are buttons. */
export function renderCalendar(box: HTMLElement, month: Date, checks: DueCheck[],
    onPick: (day: string, checks: DueCheck[]) => void): void {
    box.innerHTML = "";
    const byDay = groupByDay(checks);

    for (let i = 0; i < 7; i++) {
        box.appendChild(element("span", "cal_weekday", WEEKDAYS[(FIRST_WEEKDAY + i) % 7]));
    }

    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const blanks = (first.getDay() - FIRST_WEEKDAY + 7) % 7;
    for (let i = 0; i < blanks; i++) box.appendChild(element("div", "cal_blank"));

    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(month.getFullYear(), month.getMonth(), day);
        box.appendChild(dayCell(date, byDay.get(toIso(date)), onPick));
    }
}
