/**
 * @fileoverview Shared DOM, input sanitization, table row status highlighting,
 * and number formatting utilities used across the frontend application.
 */

import Decimal from "decimal.js";
import { BillingBatchRow, BillingProductRow } from "./billing/billing_table";
import { InventoryBatchRow, InventoryProductRow } from "./inventory/script";

/**
 * Mapping of inventory status CSS class names (`"critical"`, `"expiring"`, `"low-stock"`)
 * to human-readable tooltip descriptions.
 */
export const LABELS: Record<string, string> = {
    "critical": "Low in stock + In Expiry Period",
    "expiring": "In Expiry Period",
    "low-stock": "Stock below reorder level"
}

/**
 * Queries the DOM for the first element matching `selector` and throws an error if not found.
 *
 * @typeParam T - Expected DOM {@link Element} subtype.
 * @param selector - CSS selector string to query.
 * @returns The matched DOM element cast to `T`.
 * @throws {Error} Throws if no matching element exists in the document.
 */
export function mustGet<T extends Element>(selector: string): T {
	const element = document.querySelector<T>(selector);
	if (!element) throw new Error(`'${selector}' is not found`);
	return element;
}

/**
 * Sanitizes an `<input>` element's value in place so it only contains digits (`0-9`)
 * and at most one decimal point (`.`).
 *
 * @param input - Target `<input>` element to sanitize.
 */
export function inputFilter(input: HTMLInputElement): void {
	let cleaned = input.value.replace(/[^0-9.]/g, '');
	const parts = cleaned.split('.');
	if (parts.length > 2) cleaned = parts[0] + '.' + parts.slice(1).join('');
	input.value = cleaned;
}

/**
 * Determines the warning status CSS class for a product table row based on its
 * expiration and low-stock flags.
 *
 * @param productRow - Product record from either the billing or inventory view.
 * @returns `"critical"` if both expiring soon and low on stock, `"expiring"` if expiring soon,
 * `"low-stock"` if below reorder level, or `null` when stock levels and expiry are normal.
 */
export function prodRowColorPicker(productRow: BillingProductRow | InventoryProductRow): string | null {
    if (productRow.in_expiry_period && productRow.low_stock) return "critical";
    if (productRow.in_expiry_period) return "expiring";
    if (productRow.low_stock) return "low-stock";
    return null;
}

/**
 * Determines the warning status CSS class for a batch table row based on its expiration flag.
 *
 * @param batchRow - Batch record from either the billing or inventory view.
 * @returns `"expiring"` if the batch is within its warning window, or `null` otherwise.
 */
export function batchRowColorPicker(batchRow: BillingBatchRow | InventoryBatchRow): string | null {
    if (batchRow.in_expiry_period) return "expiring";
    return null;
}

/**
 * Formats a {@link Decimal} monetary amount into Sri Lankan Rupees (`Rs.`)
 * with comma thousands separators and two decimal places (e.g., `"Rs. 12,450.00"`).
 *
 * @param value - Monetary amount to format.
 * @returns Formatted currency string.
 */
export function formatMoney(value: Decimal): string {
    const [whole, cents] = value.toFixed(2).split(".");
    return `Rs. ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

/**
 * Formats a {@link Decimal} item quantity for display by rounding to at most
 * 2 decimal places and stripping trailing zeros (e.g., `"140.0000"` becomes `"140"`).
 *
 * @param value - Quantity value to format.
 * @returns Cleaned numeric string without unnecessary trailing fractional zeros.
 */
export function formatQuantity(value: Decimal): string {
    return value.toDecimalPlaces(2).toString();
}