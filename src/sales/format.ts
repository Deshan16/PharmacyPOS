/**
 * @fileoverview Formatting and date-conversion utilities for sales reporting views.
 * Provides helpers for currency display, decimal quantities, local ISO date strings,
 * and human-readable reporting period headers.
 */


import { SalesRange, SalesSummary } from "./utility";


/**
 * Converts a local {@link Date} instance into an ISO calendar date string (`"YYYY-MM-DD"`)
 * using the user's local timezone rather than UTC.
 *
 * @param d - Date object to format.
 * @returns Local date string formatted as `"YYYY-MM-DD"`.
 */
export const toIso = (d: Date): string => d.toLocaleDateString("sv-SE");   // "YYYY-MM-DD" in local time

/**
 * Parses a `"YYYY-MM-DD"` date string into a local {@link Date} object at midnight.
 *
 * @param text - Date string formatted as `"YYYY-MM-DD"`.
 * @returns Local {@link Date} instance representing the parsed calendar day.
 */
export function fromIso(text: string): Date {
    const [y, m, d] = text.split("-").map(Number);
    return new Date(y, m - 1, d);
}

/**
 * Three-letter English month abbreviations indexed `0..11` (January through December).
 */
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Formats the reporting date range of a {@link SalesSummary} into a human-readable header
 * based on the selected {@link SalesRange} (`"daily"`, `"weekly"`, `"monthly"`, or `"yearly"`).
 *
 * @param summary - Sales summary object containing `range_start` and `range_end`.
 * @param range - Active reporting period granularity.
 * @returns Formatted period label (e.g., `"3 Dec 2026"`, `"December 2026"`, or `"1 Jan 2026 – 31 Dec 2026"`).
 */
export function formatPeriod(summary: SalesSummary, range: SalesRange): string {
    const start = fromIso(summary.range_start);
    const end = fromIso(summary.range_end);
    const day = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    if (range === "daily") return day(start);
    if (range === "monthly") return start.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    return `${day(start)} – ${day(end)}`;
}