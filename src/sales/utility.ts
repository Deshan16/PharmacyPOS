/**
 * @fileoverview Shared TypeScript types and Tauri IPC wrapper for sales analytics.
 * Defines the data structures returned by `get_sales_summary` and the supported
 * reporting period granularities.
 */

import { invoke } from "@tauri-apps/api/core";

/**
 * Supported time-period granularities for aggregating sales reports.
 */
export type SalesRange = "daily" | "weekly" | "monthly" | "yearly";

/**
 * Single time-series data point used for rendering sales charts.
 */
export interface SalesBucket {
    /** Short axis label (e.g., `"9"`, `"Mon"`, `"16"`). */
    label: string,
    /** Descriptive label displayed in hover tooltips (e.g., `"09:00"`, `"Mon, 16 Nov 2026"`). */
    full_label: string,
    /** Net sales revenue recorded within this time bucket, serialized as a decimal string. */
    total: string,
}


/**
 * Aggregated sales performance metrics for an individual product within a reporting period.
 */
export interface TopProduct {
    /** Formatted product display name (combining product name, strength, and dosage form). */
    product: string,
    /** Total units sold across completed orders in the period, serialized as a decimal string. */
    quantity: string,
    /** Gross revenue generated prior to order-level discounts, serialized as a decimal string. */
    revenue: string,
}


/**
 * Comprehensive sales summary payload returned by the backend for a given date range.
 */
export interface SalesSummary {
    /** Inclusive start date of the reporting period formatted as `"YYYY-MM-DD"`. */
    range_start: string,
    /** Inclusive end date of the reporting period formatted as `"YYYY-MM-DD"`. */
    range_end: string,
    /** Total number of completed orders in the period. */
    order_count: number,
    /** Net revenue collected after subtracting discounts (`total_amount - discount`), serialized as a decimal string. */
    total_sales: string,
    /** Total quantity of individual items sold across all completed orders, serialized as a decimal string. */
    items_sold: string,
    /** Mean net revenue per order, serialized as a decimal string (`"0"` if `order_count` is `0`). */
    average_order: string,
    /** Sum of all discounts applied across completed orders, serialized as a decimal string. */
    discount_total: string,
    /** Net sales revenue collected via cash payments, serialized as a decimal string. */
    cash_total: string,
    /** Net sales revenue collected via card payments, serialized as a decimal string. */
    card_total: string,
    /** Chronological breakdown of net sales across the period (24 hours, 7 days, days in month, or 12 months; empty buckets have total `"0"`). */
    buckets: SalesBucket[],
    /** Up to 10 highest-selling products ordered by quantity sold, then by revenue. */
    top_products: TopProduct[],
    /** Net sales revenue collected via QR payments, serialized as a decimal string. */
    qr_total: string,
    /** Net sales revenue collected via online payments, serialized as a decimal string. */
    online_total: string,
    /** Total expenses recorded in the period, serialized as a decimal string. */
    expenses_total: string,
    /** Cash sales minus expenses (may be negative), serialized as a decimal string. */
    cash_in_hand: string,
}

/**
 * Invokes the backend `get_sales_summary` command to retrieve aggregated sales metrics
 * for the period containing `date`.
 *
 * @param range - Reporting period granularity (`"daily"`, `"weekly"`, `"monthly"`, or `"yearly"`).
 * @param date - Anchor date formatted as `"YYYY-MM-DD"` identifying the target period.
 * @returns A promise resolving to the {@link SalesSummary} payload.
 * @throws Rejects if the user lacks administrator privileges, `range` is invalid, or the database query fails.
 */
export function getSalesSummary(range: SalesRange, date: string): Promise<SalesSummary> {
    return invoke("get_sales_summary", { range: range, date: date });
}

/**
 * One bar of the net profit chart (a day, or a month for the yearly range).
 */
export interface ProfitBucket {
    /** Short axis label (e.g., `"Mon"`, `"16"`, `"Jan"`). */
    label: string,
    /** Tooltip label (e.g., `"Mon, 16 Nov 2026"`). */
    full_label: string,
    /** Net sales (cash + card + QR + online) in this bucket, serialized as a decimal string. */
    sales: string,
    /** Expenses paid in cash in this bucket, serialized as a decimal string. */
    cash_expenses: string,
    /** Written checks falling due in this bucket, serialized as a decimal string. */
    cheques_due: string,
    /** `sales - cash_expenses - cheques_due`; negative on a loss, serialized as a decimal string. */
    net_profit: string,
}

/**
 * Profit report for one period: total sales - cash expenses - checks due.
 */
export interface ProfitSummary {
    /** Inclusive start date, `"YYYY-MM-DD"`. */
    range_start: string,
    /** Inclusive end date, `"YYYY-MM-DD"`. */
    range_end: string,
    total_sales: string,
    cash_expenses: string,
    cheques_due: string,
    net_profit: string,
    /** Chart bars: one per day (one per month for `"yearly"`). `"daily"` has a single bucket. */
    buckets: ProfitBucket[],
}

/**
 * Invokes the backend `get_profit_summary` command for the period containing `date`.
 *
 * @param range - Reporting period granularity.
 * @param date - Anchor date formatted as `"YYYY-MM-DD"`.
 * @returns A promise resolving to the {@link ProfitSummary} payload.
 */
export function getProfitSummary(range: SalesRange, date: string): Promise<ProfitSummary> {
    return invoke("get_profit_summary", { range: range, date: date });
}
