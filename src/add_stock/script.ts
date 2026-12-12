/**
 * @fileoverview Frontend controller for the stock intake page.
 * Handles product search modal interactions, input validation, and submitting
 * new inventory batches to the Tauri backend.
 */


import Decimal from "decimal.js";
import { invoke } from "@tauri-apps/api/core";
import { inputFilter, mustGet } from "../utilities";
import { requireUser } from "../auth";

/**
 * Product search result returned by the backend when selecting an item to restock.
 */
interface StockProductSearch {
    /** Unique database identifier for the product. */
    prod_id: number,
    /** Category code of the product (e.g., `"gro"` for grocery or medicine codes). */
    prod_type: string,
    /** Display or brand name of the product. */
    name: string,
    /** Active pharmaceutical ingredient or generic name (empty/null for non-medicines). */
    generic_name: string,
    /** Manufacturer or pharmaceutical company name. */
    company: string,
    /** Dosage strength (e.g., `"500mg"`). */
    strength: string,
    /** Dosage form (e.g., `"Tablet"`, `"Syrup"`). */
    form: string
}


/**
 * Payload sent to the backend when creating a new stock batch.
 * Numeric fields are formatted as fixed-precision decimal strings.
 */
interface NewBatchDetails {
    /** Target product ID to associate the new batch with. */
    prod_id: number,
    /** Manufacturer or internal lot/batch code. */
    batch_number: string,
    /** Initial stock quantity received, formatted to 4 decimal places. */
    quantity: string,
    /** Unit purchase cost paid to the supplier, formatted to 2 decimal places. */
    unit_bought_price: string,
    /** Unit retail selling price, formatted to 2 decimal places. */
    unit_sell_price: string,
    /** Expiration date formatted as `"YYYY-MM-DD"`. */
    expiry_date: string,
}


await requireUser();  // Redirect back to login page. Prevent access by not logged in users.

const form = mustGet<HTMLFormElement>("#stock_form");
const searchWindow = mustGet<HTMLDivElement>("#search_window");
const overlay = mustGet<HTMLDivElement>("#overlay");
const searchTextBox = mustGet<HTMLInputElement>("#search_text");
const clearTextButton = mustGet<HTMLButtonElement>("#clear");
const tableBox = mustGet<HTMLDivElement>("#results_box");
const tableTBody = mustGet<HTMLTableSectionElement>("#results_body");
const idDisplay = mustGet<HTMLSpanElement>("#selected_id");
const nameDisplay = mustGet<HTMLSpanElement>("#selected_name");
const batchNumberInput = mustGet<HTMLInputElement>("#batch_number");
const quantityInput = mustGet<HTMLInputElement>("#quantity");
const expiryDateInput = mustGet<HTMLInputElement>("#expiry_date");
const boughtPriceInput = mustGet<HTMLInputElement>("#unit_bought_price");
const sellPriceInput = mustGet<HTMLInputElement>("#unit_sell_price");
const formMsgBar = mustGet<HTMLParagraphElement>("#form_msg");
const productBox = mustGet<HTMLDivElement>("#product_box");


let selectedProductId: number | null = null;
let searchRequest = 0;

/** Today as YYYY-MM-DD in the computer's local time. */
function todayISO(): string {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${mm}-${dd}`;
}

initAddStock();

/**
 * Initializes all DOM event listeners for the stock intake page, including the
 * product search modal, input sanitization, and form submission.
 */
function initAddStock() {
    expiryDateInput.min = todayISO();
    
    mustGet<HTMLButtonElement>("#search_product").addEventListener("click", async () => {
        searchWindow.hidden = false;
        overlay.hidden = false;
        searchTextBox.focus();
    });
    
    searchTextBox.addEventListener("input", () => {
        clearTextButton.hidden = searchTextBox.value === '';
        tableBox.hidden = searchTextBox.value === '';
        loadData(searchTextBox.value);
    });
    
    overlay.addEventListener("click", () => {
        closeSearchWindow();
    });
    
    form.addEventListener("input", clearMessage);
    
    form.addEventListener("submit", async (event: SubmitEvent) => {
        event.preventDefault();
        
        const submitButton= mustGet<HTMLButtonElement>("#submit_stock");
        submitButton.disabled = true;
        try {
            const error = validate();
            if (error) {
                showMessage(error, true);
                return;
            }
            
            const batchNumber = batchNumberInput.value.trim();
            const batch: NewBatchDetails = {
                prod_id: selectedProductId!,
                batch_number: batchNumber,
                quantity: new Decimal(quantityInput.value).toFixed(4),
                unit_bought_price: new Decimal(boughtPriceInput.value).toFixed(2),
                unit_sell_price: new Decimal(sellPriceInput.value).toFixed(2),
                expiry_date: expiryDateInput.value
            }
            await addBatchToDatabase(batch);
            resetFrom();
            showMessage(`Batch ${batchNumber} added to ${nameDisplay.textContent}.`, false);
        } catch (err) {
            alert(err);
        } finally {
            submitButton.disabled = false;
        }
    });
    
    document.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Escape" && !searchWindow.hidden) closeSearchWindow();
    });
    
    clearTextButton.addEventListener("click", clearSearchWindow);
    
    [quantityInput, boughtPriceInput, sellPriceInput].forEach((inp) => {
        inp.addEventListener("input", () => inputFilter(inp));
    });
}

/**
 * Queries matching products from the backend and populates the search results table.
 * Attaches click handlers to each row to select the product and populate the form header.
 *
 * @param text - Search query string entered by the user.
 */
async function loadData(text: string): Promise<void> {
    const requestId = ++searchRequest;
    if (text.trim() === '') {
        tableBox.innerHTML = '';
        return;
    }
    try {
        const products = await getIdForAddStock(text);
        if (requestId !== searchRequest) return;
        tableTBody.innerHTML = '';
        products.forEach((prodRow) => {
            const prodTableRow = tableTBody.insertRow();
            tableRowBuilder(prodTableRow, prodRow);
            prodTableRow.addEventListener("click", () => {
                selectedProductId = prodRow.prod_id;
                idDisplay.innerText = String(prodRow.prod_id);
                nameDisplay.innerText = `${prodRow.name} ${prodRow.generic_name ? prodRow.generic_name : ''} ${prodRow.company ? prodRow.company : ''} ${prodRow.form ? prodRow.form : ''} ${prodRow.strength ? prodRow.strength : ''}`;
                productBox.classList.add("selected");
                closeSearchWindow();
                clearMessage();
            });
        });
    } catch (err) {
        if (requestId === searchRequest) alert(err)
    }
}

/**
 * Resets the search modal inputs and hides both the modal window and backdrop overlay.
 */
function closeSearchWindow(): void {
    clearSearchWindow();
    searchWindow.hidden = true;
    overlay.hidden = true;
}

/**
 * Clears the product search input, hides the clear button and results container,
 * empties the table body, and returns focus to the search input.
 */
function clearSearchWindow(): void {
    searchRequest++;
    searchTextBox.value = '';
    clearTextButton.hidden = true;
    tableBox.hidden = true;
    tableTBody.innerHTML = '';
    searchTextBox.focus();
}

/**
 * Populates a table row element with formatted product metadata cells.
 *
 * @param prodTableRow - Target `<tr>` element to insert cells into.
 * @param prodRow - Product search data object used to populate the row.
 */
function tableRowBuilder(prodTableRow: HTMLTableRowElement, prodRow: StockProductSearch): void {
    prodTableRow.insertCell().innerText = String(prodRow.prod_id);
    prodTableRow.insertCell().innerText = prodRow.prod_type === "gro" ? "Grocery" : "Medicine";
    prodTableRow.insertCell().innerText = prodRow.name;
    prodTableRow.insertCell().innerText = prodRow.generic_name ? prodRow.generic_name : '-';
    prodTableRow.insertCell().innerText = prodRow.company ? prodRow.company : '-';
    prodTableRow.insertCell().innerText = prodRow.form ? prodRow.form : '-';
    prodTableRow.insertCell().innerText = prodRow.strength ? prodRow.strength : '-';
}

/**
 * Validates all stock intake form inputs before submission.
 *
 * Checks product selection, batch number, positive numeric quantities/prices,
 * selling price >= bought price, and valid non-expired `YYYY-MM-DD` date format.
 *
 * @returns A user-facing validation error message, or `null` if all inputs are valid.
 */
function validate(): string | null {
    if (selectedProductId === null) return "Select a Product first."
    if (batchNumberInput.value.trim() === '') return "Enter the batch number.";
    
    const quantity = toDecimal(quantityInput.value);
    if (quantity === null || quantity.lte(0)) return "Quantity must be more than 0.";
    if (quantity.decimalPlaces() > 4) return "Quantity can have at most 4 decimal places.";
    
    const bought = toDecimal(boughtPriceInput.value);
    if (bought === null || bought.lte(0)) return "Enter the unit bought price.";
    if (bought.decimalPlaces() > 2) return "Prices can have at most 2 decimal places.";
    
    const sell = toDecimal(sellPriceInput.value);
    if (sell === null || sell.lte(0)) return "Enter the unit sell price.";
    if (sell.decimalPlaces() > 2) return "Prices can have at most 2 decimal places.";
    if (sell.lt(bought)) return "Unit sell price is lower than the bought price.";
    
    if (expiryDateInput.value.trim() === '') return "Enter the expiry date.";
    if (!isValidDate(expiryDateInput.value)) return "Enter the expiry date as YYYY-MM-DD.";
    if (expiryDateInput.value.trim() < todayISO()) return "This batch has already expired.";
    
    return null
}

/**
 * Safely parses a numeric string into a {@link Decimal} instance.
 *
 * @param value - Raw string input to parse.
 * @returns The parsed {@link Decimal}, or `null` if parsing fails.
 */
function toDecimal(value: string): Decimal | null {
    try {
        return new Decimal(value);
    } catch (err) {
        return null;
    }
}

/**
 * Displays a status or validation message in the form feedback banner.
 *
 * @param text - Message content to display.
 * @param isError - Applies error styling when `true`, or success/info styling when `false`.
 */
function showMessage(text: string, isError: boolean): void {
    formMsgBar.textContent = text;
    formMsgBar.classList.toggle("error", isError);
    formMsgBar.hidden = false;
}

/**
 * Hides the form status/error feedback banner.
 */
function clearMessage(): void {
    formMsgBar.hidden = true;
}

/**
 * Resets the stock intake form fields and clears the currently selected product state.
 */
function resetFrom(): void {
    form.reset();
    selectedProductId = null;
    idDisplay.textContent = "ID";
    nameDisplay.textContent = "No product selected";
    productBox.classList.remove("selected");
}

/**
 * Verifies that a string strictly matches `"YYYY-MM-DD"` and represents a real calendar date
 * (e.g., rejects `"2026-02-30"`).
 *
 * @param value - Date string to validate.
 * @returns `true` if `value` is a valid calendar date in `YYYY-MM-DD` format; otherwise `false`.
 */
function isValidDate(value: string): boolean {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return false;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(y, mo - 1, d);
    return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}

// [start]====================================[invoke]======================================================

/**
 * Invokes the backend `get_product_id_for_stock` command to search products
 * eligible for restocking.
 *
 * @param text - Substring search query matched against product name, generic name, or company.
 * @returns A promise resolving to an array of matching {@link StockProductSearch} records.
 * @throws Rejects if the user lacks administrator privileges or the database query fails.
 */
function getIdForAddStock(text: string): Promise<StockProductSearch[]> {
	return invoke<StockProductSearch[]>("get_product_id_for_stock", { text: text });
}

/**
 * Invokes the backend `add_new_stock` command to persist a new active batch record.
 *
 * @param batchDetails - {@link NewBatchDetails} payload containing pricing, quantity, and expiry metadata.
 * @returns A promise that resolves once the database transaction commits.
 * @throws Rejects if the user lacks administrator privileges or the database insertion fails.
 */
function addBatchToDatabase(batchDetails: NewBatchDetails): Promise<void> {
	return invoke("add_new_stock", { batch: batchDetails });
}

// [end]======================================[invoke]======================================================
