import { invoke } from "@tauri-apps/api/core";

export type SalesRange = "daily" | "weekly" | "monthly" | "yearly";

export interface SalesBucket {
    /// Short axis label: "9", "Mon", "16".
    label: string,
    /// Longer text for the hover tooltip: "09:00", "Mon, 16 Nov 2026".
    full_label: string,
    total: string,
}

export interface TopProduct {
    product: string,
    quantity: string,
    revenue: string,
}

export interface SalesSummary {
    /// First and last day of the period, "YYYY-MM-DD".
    range_start: string,
    range_end: string,
    order_count: number,
    /// Money taken after discounts (Orders.total_amount minus Orders.discount).
    total_sales: string,
    items_sold: string,
    average_order: string,
    discount_total: string,
    cash_total: string,
    card_total: string,
    /// Daily: 24 hours. Weekly: 7 days. Monthly: every day of the month. Empty buckets have total 0.
    buckets: SalesBucket[],
    top_products: TopProduct[],
}

export function getSalesSummary(range: SalesRange, date: string): Promise<SalesSummary> {
    return invoke("get_sales_summary", { range: range, date: date });
}