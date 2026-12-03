/**
 * @fileoverview Frontend controller for the inventory reorder list view.
 * Fetches low-stock products from the Tauri backend, handles live search
 * filtering, and renders the reorder table or empty-state message.
 */


import { invoke } from "@tauri-apps/api/core";
import { requireUser } from "../auth";
import { formatQuantity, mustGet } from "../utilities";
import Decimal from "decimal.js";

/**
 * Represents a product that has fallen to or below its reorder stock threshold.
 */
export interface ReorderItems {
    /** Unique database identifier for the product. */
    prod_id: number,
    /** Category code of the product (e.g., `"gro"` for grocery or medicine codes). */
    prod_type: string,
    /** Display or brand name of the product. */
    name: string,
    /** Minimum stock threshold that triggers a reorder alert, serialized as a decimal string. */
    reorder_level: string,
    /** Total non-expired stock across active batches, serialized as a decimal string. */
    stock: string,
    /** Deficit quantity needed to reach `reorder_level`, serialized as a decimal string. */
    shortfall: string,
    /** Active pharmaceutical ingredient or generic name, or `null` if not a medicine. */
    generic_name: string | null,
    /** Manufacturer or pharmaceutical company name, or `null` if not applicable. */
    company: string | null
}


await requireUser();

const reorderTable = mustGet<HTMLTableSectionElement>("#reorder_table tbody");
const emptyLabel = mustGet<HTMLParagraphElement>("#empty");
const input  = mustGet<HTMLInputElement>("#search_text");
const clearTextButton = mustGet<HTMLButtonElement>(".clear");

initReorderLevel();

/**
 * Initializes the reorder report view by loading all low-stock products
 * and binding listeners for refreshing and live search filtering.
 */
function initReorderLevel() {
    loadData('');
    
    mustGet<HTMLButtonElement>("#refresh").addEventListener("click", async () => loadData(''));
    
    input.addEventListener("input", async () => {
        clearTextButton.hidden = input.value === '';
        loadData(input.value);
    });
    
    clearTextButton.addEventListener("click", async () => {
        input.value = '';
        loadData('');
        clearTextButton.hidden = true;
    });
}

/**
 * Fetches reorder items matching `text` and renders them into `#reorder_table`.
 * Toggles the empty-state label when no matching low-stock items are found.
 *
 * @param text - Substring search filter (pass `""` to load all reorder items).
 */
async function loadData(text: string) {
    reorderTable.innerHTML = "";
    const rows = await generateReorderList(text)
    
    emptyLabel.hidden = true;
    reorderTable.hidden = false;
    
    if (rows.length === 0) {
        emptyLabel.hidden = false;
        reorderTable.hidden = true;
    }
    
    rows.forEach((row) => {
        const tableRow = reorderTable.insertRow()
        
        tableRow.insertCell().innerText = String(row.prod_id);
        tableRow.insertCell().innerText = row.prod_type === "gro" ? "Grocery" : "Medicine";
        tableRow.insertCell().innerText = row.name;
        tableRow.insertCell().innerText = row.generic_name ? row.generic_name : '-';
        tableRow.insertCell().innerText = row.company ? row.company : '-';
        tableRow.insertCell().innerText = formatQuantity(new Decimal(row.stock));
    });
}

/**
 * Invokes the backend `generate_reorder_list` command to retrieve low-stock products.
 *
 * @param text - Substring search query matched against product name, generic name, or company.
 * @returns A promise resolving to an array of {@link ReorderItems} records.
 * @throws Rejects if the user is not logged in or the database query fails.
 */
export function generateReorderList(text: string): Promise<ReorderItems[]> {
	return invoke<ReorderItems[]>("generate_reorder_list", { text: text });
}