import Decimal from "decimal.js";
import { SalesRange, SalesSummary } from "./utility";

export function formatMoney(value: Decimal): string {
    const [whole, cents] = value.toFixed(2).split(".");
    return `Rs. ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

/** Quantities come as "140.0000"; show "140". */
export function formatQuantity(value: Decimal): string {
    return value.toDecimalPlaces(2).toString();
}

export const toIso = (d: Date): string => d.toLocaleDateString("sv-SE");   // "YYYY-MM-DD" in local time
export function fromIso(text: string): Date {
    const [y, m, d] = text.split("-").map(Number);
    return new Date(y, m - 1, d);
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatPeriod(summary: SalesSummary, range: SalesRange): string {
    const start = fromIso(summary.range_start);
    const end = fromIso(summary.range_end);
    const day = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    if (range === "daily") return day(start);
    if (range === "monthly") return start.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    return `${day(start)} – ${day(end)}`;
}