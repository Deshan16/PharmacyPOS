import { invoke } from "@tauri-apps/api/core";
import { InventoryBatchRow, InventoryProductRow, UnitPriceChangeData } from "./script";

/**
 * Invokes the backend `inventory_get_product` command to retrieve filtered active products.
 *
 * @param text - Substring search filter matched against "name strength" (e.g. `sitagliptin 50mg`) or "brand strength" (e.g. `sitaglip 50mg`).
 * @returns A promise resolving to an array of {@link InventoryProductRow} records.
 * @throws Rejects if the user is not logged in or the database query fails.
 */
export function inventoryGetProducts(text: string): Promise<InventoryProductRow[]> {
	return invoke<InventoryProductRow[]>("inventory_get_product", { text: text });
}

/**
 * Invokes the backend `inventory_get_batches` command to fetch all active batches for a product.
 *
 * @param prodId - Unique database identifier of the parent product.
 * @returns A promise resolving to an array of {@link InventoryBatchRow} records.
 * @throws Rejects if the user is not logged in or the database query fails.
 */
export function inventoryGetBatches(prodId: number): Promise<InventoryBatchRow[]> {
	return invoke<InventoryBatchRow[]>("inventory_get_batches", { prodId: prodId });
}

/**
 * Invokes the backend `update_reorder_level` command to update a product's low-stock threshold.
 *
 * @param prod_id - Unique database identifier of the target product.
 * @param value - New reorder level formatted as a decimal string.
 * @returns A promise that resolves once the database update commits.
 * @throws Rejects if the user lacks admin privileges, parsing fails, or the database update errors.
 */
export function updateReorderLevel(prod_id: number, value: string): Promise<void> {
	return invoke("update_reorder_level", { prodId: prod_id, value: value });
}

/**
 * Invokes the backend `update_expiry_warning` command to update a product's expiry warning window.
 *
 * @param prod_id - Unique database identifier of the target product.
 * @param value - Number of days prior to expiration to flag batches.
 * @returns A promise that resolves once the database update commits.
 * @throws Rejects if the user lacks admin privileges or the database update errors.
 */
export function updateExpiryWarning(prod_id: number, value: number): Promise<void> {
	return invoke("update_expiry_warning", { prodId: prod_id, value: value });
}

/**
 * Invokes the backend `disable_batch` command to soft-delete an active batch.
 *
 * @param batch_id - Unique database identifier of the batch to disable.
 * @returns A promise that resolves once the database update commits.
 * @throws Rejects if the user lacks admin privileges or the batch is not found/already disabled.
 */
export function disableBatch(batch_id: number): Promise<void> {
    return invoke("disable_batch", { batchId: batch_id });
}

/**
 * Invokes the backend `update_price` command to update a batch's unit selling price.
 *
 * @param details - {@link UnitPriceChangeData} payload containing the target `batch_id` and new `price`.
 * @returns A promise that resolves once the database update commits.
 * @throws Rejects if the user lacks admin privileges or the database update errors.
 */
export function updateUnitPrice(details: UnitPriceChangeData): Promise<void> {
    return invoke("update_price", { details: details });
}
