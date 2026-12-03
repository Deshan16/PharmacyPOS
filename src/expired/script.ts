/**
 * @fileoverview Frontend controller for the expired stock report view.
 * Queries expired product batches from the Tauri backend, handles live search
 * filtering, and renders the results table or empty-state message.
 */

import { invoke } from "@tauri-apps/api/core";
import { requireUser } from "../auth";
import { formatQuantity, mustGet } from "../utilities";
import Decimal from "decimal.js";

/**
 * Represents an expired product batch returned by the Tauri backend.
 */
interface ExpiredItem {
    /** Unique database identifier for the parent product. */
    prod_id: number,
    /** Category code of the product (e.g., `"gro"` for grocery or medicine codes). */
    prod_type: string,
    /** Display or brand name of the product. */
    name: string,
    /** Unique database identifier for the expired batch. */
    batch_id: number,
    /** Manufacturer or internal lot/batch code. */
    batch_number: string,
    /** Calendar expiration date formatted as `"YYYY-MM-DD"`. */
    expiry_date: string,
    /** Remaining unsold stock quantity in the batch, serialized as a decimal string. */
    current_stock: string,
    /** Active pharmaceutical ingredient or generic name, or `null` if not a medicine. */
    generic_name: string | null,
    /** Manufacturer or pharmaceutical company name, or `null` if not applicable. */
    company: string | null
}


await requireUser();

const expiredTable = mustGet<HTMLTableSectionElement>("#expired_table tbody");
const emptyLabel = mustGet<HTMLParagraphElement>("#empty");
const input  = mustGet<HTMLInputElement>("#search_text");
const clearTextButton = mustGet<HTMLButtonElement>(".clear");

initExpiry()

/**
 * Initializes the expired stock report view by loading all expired batches
 * and attaching event listeners for refreshing and live search filtering.
 */
function initExpiry(): void {
    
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
 * Fetches expired inventory batches matching `text` and renders them into `#expired_table`.
 * Toggles the empty-state label when no matching expired items are found.
 *
 * @param text - Substring search filter (pass `""` to load all expired batches).
 */
async function loadData(text: string) {
    expiredTable.innerHTML = "";
    const rows = await generateExpiredList(text);
    
    emptyLabel.hidden = true;
    expiredTable.hidden = false;
    
    if (rows.length === 0) {
        emptyLabel.hidden = false;
        expiredTable.hidden = true;
    }
    
    rows.forEach((row) => {
        const tableRow = expiredTable.insertRow()
        
        tableRow.insertCell().innerText = String(row.prod_id);
        tableRow.insertCell().innerText = row.prod_type === "gro" ? "Grocery" : "Medicine";
        tableRow.insertCell().innerText = row.name;
        tableRow.insertCell().innerText = row.generic_name ? row.generic_name : '-';
        tableRow.insertCell().innerText = row.company ? row.company : '-';
        tableRow.insertCell().innerText = String(row.batch_id);
        tableRow.insertCell().innerText = row.batch_number;
        tableRow.insertCell().innerText = row.expiry_date;
        tableRow.insertCell().innerText = formatQuantity(new Decimal(row.current_stock));
    });
}

/**
 * Invokes the backend `generate_expired_list` command to retrieve expired batches.
 *
 * @param text - Substring search query matched against product name, generic name, or company.
 * @returns A promise resolving to an array of {@link ExpiredItem} records.
 * @throws Rejects if the user is not logged in or the database query fails.
 */
export function generateExpiredList(text: string): Promise<ExpiredItem[]> {
	return invoke<ExpiredItem[]>("generate_expired_list", { text: text });
}