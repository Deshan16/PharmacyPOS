/**
 * @fileoverview Frontend controller for the expired stock report view.
 * Queries expired product batches from the Tauri backend, handles live search
 * filtering, and renders the results table or empty-state message.
 */

import { invoke } from "@tauri-apps/api/core";
import { isAdmin, requireUser } from "../auth";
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
    /** Brand name of the medicine, or `null` if not a medicine. (The generic name is `name`.) */
    brand_name: string | null
}


const user = await requireUser();
/** Only admins can remove a batch; everyone else just sees the list. */
const canRemove = isAdmin(user);

const expiredTable = mustGet<HTMLTableSectionElement>("#expired_table tbody");
const emptyLabel = mustGet<HTMLParagraphElement>("#empty");
const input  = mustGet<HTMLInputElement>("#search_text");
const clearTextButton = mustGet<HTMLButtonElement>(".clear");
const removeDialog = mustGet<HTMLDialogElement>("#remove_dialog");
const removeText = mustGet<HTMLParagraphElement>("#remove_text");
const removeError = mustGet<HTMLParagraphElement>("#remove_error");
const removeConfirm = mustGet<HTMLButtonElement>("#remove_confirm");

/** The batch the confirmation popup is open for. */
let batchToRemove: ExpiredItem | null = null;

initExpiry()

/**
 * Initializes the expired stock report view by loading all expired batches
 * and attaching event listeners for refreshing and live search filtering.
 */
function initExpiry(): void {
    mustGet<HTMLTableCellElement>("#action_head").hidden = !canRemove;
    initRemoveDialog();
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
        tableRow.insertCell().innerText = row.brand_name ? row.brand_name : '-';
        tableRow.insertCell().innerText = String(row.batch_id);
        tableRow.insertCell().innerText = row.batch_number;
        tableRow.insertCell().innerText = row.expiry_date;
        tableRow.insertCell().innerText = formatQuantity(new Decimal(row.current_stock));
        
        if (canRemove) {
            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "btn btn_danger remove_btn";
            removeButton.textContent = "Remove";
            removeButton.addEventListener("click", () => openRemoveDialog(row));
            tableRow.insertCell().appendChild(removeButton);
        }
    });
}

/**
 * Opens the confirmation popup for removing an expired batch.
 *
 * @param row - The expired batch whose "Remove" button was clicked.
 */
function openRemoveDialog(row: ExpiredItem): void {
    batchToRemove = row;
    const product = row.brand_name ? `${row.name} (${row.brand_name})` : row.name;
    removeText.textContent = `${product}, batch ${row.batch_number}, expired ${row.expiry_date}, ` +
        `${formatQuantity(new Decimal(row.current_stock))} left in stock.`;
    removeError.hidden = true;
    removeConfirm.disabled = false;
    removeDialog.showModal();
}

/** Wires the popup's buttons: cancel, click outside, and confirm (remove, then reload the list). */
function initRemoveDialog(): void {
    mustGet<HTMLButtonElement>("#remove_cancel").addEventListener("click", () => removeDialog.close());
    removeDialog.addEventListener("click", (event) => {
        if (event.target === removeDialog) removeDialog.close();
    });
    removeConfirm.addEventListener("click", async () => {
        if (!batchToRemove) return;
        removeConfirm.disabled = true;
        try {
            await removeExpiredBatch(batchToRemove.batch_id);
            removeDialog.close();
            loadData(input.value);
        } catch (err) {
            removeError.textContent = String(err);
            removeError.hidden = false;
            removeConfirm.disabled = false;
        }
    });
}

/**
 * Invokes the backend `generate_expired_list` command to retrieve expired batches.
 *
 * @param text - Substring search query matched against "name strength" (e.g. `sitagliptin 50mg`) or "brand strength" (e.g. `sitaglip 50mg`).
 * @returns A promise resolving to an array of {@link ExpiredItem} records.
 * @throws Rejects if the user is not logged in or the database query fails.
 */
export function generateExpiredList(text: string): Promise<ExpiredItem[]> {
	return invoke<ExpiredItem[]>("generate_expired_list", { text: text });
}

/**
 * Invokes the backend `remove_expired_batch` command (admin only). A batch with no sales is deleted;
 * one that was sold from is kept for the sales records but hidden from every list.
 *
 * @param batchId - Database identifier of the expired batch.
 * @throws Rejects if the user is not an admin, the batch is not expired or is already gone, or the database fails.
 */
export function removeExpiredBatch(batchId: number): Promise<void> {
	return invoke("remove_expired_batch", { batchId: batchId });
}
