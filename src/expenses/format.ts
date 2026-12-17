/** Dates, counts and text parsing. No DOM access. */

import Decimal from "decimal.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const toIso = (d: Date): string => d.toLocaleDateString("sv-SE");
export const formatDay = (d: Date): string => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
export const formatMonth = (d: Date): string => `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
export const formatIsoDay = (value: string | null): string => {
    if (!value) return "—";
    const [year, month, day] = value.split("-").map(Number);
    return formatDay(new Date(year, month - 1, day));
};
export const isToday = (d: Date): boolean => toIso(d) === toIso(new Date());
export const isThisMonth = (d: Date): boolean => {
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
};
export const plural = (count: number): string => `${count} expense${count === 1 ? "" : "s"}`;
export const addDays = (d: Date, days: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

export function parseDecimal(text: string): Decimal | null {
    try {
        return text.trim() === "" ? null : new Decimal(text);
    } catch {
        return null;
    }
}

/** Trimmed text, or `null` when it is blank. */
export function optionalText(text: string): string | null {
    const value = text.trim();
    return value === "" ? null : value;
}
