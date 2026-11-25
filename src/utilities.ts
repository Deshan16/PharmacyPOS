import Decimal from "decimal.js";
import { BillingBatchRow, BillingProductRow } from "./billing/billing_table";
import { InventoryBatchRow, InventoryProductRow } from "./inventory/tables";

export const LABELS: Record<string, string> = {
    "critical": "Low in stock + In Expiry Period",
    "expiring": "In Expiry Period",
    "low-stock": "Stock below reorder level"
}

export function mustGet<T extends Element>(selector: string): T {
	const element = document.querySelector<T>(selector);
	if (!element) throw new Error(`'${selector}' is not found`);
	return element;
}

export function inputFilter(input: HTMLInputElement): void {
	let cleaned = input.value.replace(/[^0-9.]/g, '');
	const parts = cleaned.split('.');
	if (parts.length > 2) cleaned = parts[0] + '.' + parts.slice(1).join('');
	input.value = cleaned;
}

export function prodRowColorPicker(productRow: BillingProductRow | InventoryProductRow): string | null {
    if (productRow.in_expiry_period && productRow.low_stock) return "critical";
    if (productRow.in_expiry_period) return "expiring";
    if (productRow.low_stock) return "low-stock";
    return null;
}

export function batchRowColorPicker(batchRow: BillingBatchRow | InventoryBatchRow): string | null {
    if (batchRow.in_expiry_period) return "expiring";
    return null;
}

export function formatMoney(value: Decimal): string {
    return `Rs. ${value.toFixed(2)}`;
}