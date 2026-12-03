/**
 * @fileoverview Frontend controller for the inventory management page.
 * Handles product search filtering, batch drill-down modals, context menus,
 * inline threshold/price editing, and inventory valuation summaries.
 */


import Decimal from "decimal.js";
import { batchRowColorPicker, formatMoney, formatQuantity, inputFilter, LABELS, mustGet, prodRowColorPicker } from "../utilities";
import { isAdmin, requireUser } from "../auth";
import { invoke } from "@tauri-apps/api/core";

/**
 * Aggregated product inventory record returned by the Tauri backend.
 */
export interface InventoryProductRow {
    /** Unique database identifier for the product. */
    prod_id: number,
    /** Category code of the product (e.g., `"gro"` for grocery or medicine codes). */
    prod_type: string,
    /** Display or brand name of the product. */
    name: string,
    /** Minimum stock threshold before low-stock warning triggers, serialized as a decimal string. */
    reorder_level: string,
    /** Total non-expired stock across active batches, serialized as a decimal string. */
    stock: string,
    /** Indicates whether any active batch with stock falls within the expiration warning window. */
    in_expiry_period: boolean,
    /** Indicates whether current stock is at or below `reorder_level`. */
    low_stock: boolean,
    /** Number of days before expiration to begin flagging batches. */
    expiry_warning_days: number,
    /** Total inventory valuation (`stock * unit_bought_price`), serialized as a decimal string. */
    total_value: string,
    /** Active pharmaceutical ingredient or generic name, or `null` if not a medicine. */
    generic_name: string | null,
    /** Manufacturer or pharmaceutical company name, or `null` if not applicable. */
    company: string | null,
    /** Dosage strength (e.g., `"500mg"`), or `null` if not applicable. */
    strength: string | null,
    /** Dosage form (e.g., `"Tablet"`, `"Syrup"`), or `null` if not applicable. */
    form: string | null,
}


/**
 * Individual batch record displayed in the product batch drill-down modal.
 */
export interface InventoryBatchRow {
    /** Unique database identifier for the batch. */
    batch_id: number,
    /** Manufacturer or internal lot/batch code. */
    batch_number: string,
    /** Cost per unit paid to the supplier, serialized as a decimal string. */
    unit_bought_price: string,
    /** Retail selling price per unit, serialized as a decimal string. */
    unit_sell_price: string,
    /** Calendar expiration date formatted as `"YYYY-MM-DD"`. */
    expiry_date: string,
    /** Available quantity remaining in this batch, serialized as a decimal string. */
    current_stock: string,
    /** Days remaining until `expiry_date` (negative if already expired). */
    remaining: number,
    /** Indicates whether this batch expires within the parent product's warning window. */
    in_expiry_period: boolean
}


/**
 * Payload sent to the backend when updating a batch's unit selling price.
 */
interface UnitPriceChangeData {
    /** Target batch ID to update. */
    batch_id: number,
    /** New unit selling price formatted as a decimal string. */
    price: string
}


const user = await requireUser();

const productTableBody = mustGet<HTMLTableSectionElement>("#invn_table tbody");
const textInput = mustGet<HTMLInputElement>("#search_text");
const clearButton = mustGet<HTMLButtonElement>(".clear");
const batchWindow = mustGet<HTMLDivElement>(".batch_window");
const batchTbody = mustGet<HTMLTableSectionElement>("#batch_table tbody");
const overlay = mustGet<HTMLDivElement>(".overlay");
const prodMenu = mustGet<HTMLDivElement>("#row_menu");
const batchMenu = mustGet<HTMLDivElement>("#batch_menu");

let activeInventoryRow: HTMLTableRowElement | null;
let activeBatch: { id: number, row: HTMLTableRowElement } | null = null;

initInventory(); // init

/**
 * Initializes the inventory management view by loading initial product data
 * and binding listeners for search filtering, modal dismissal, and admin context menus.
 */
function initInventory(): void {
    loadData("");         
    
    textInput.addEventListener("input",() => {
        clearButton.hidden = textInput.value === ''; 
        loadData(textInput.value)
    });
    
    clearButton.addEventListener("click", () => {
        textInput.value = '';
        clearButton.hidden = textInput.value === ''; 
        loadData('');
        textInput.focus();
    });
    
    overlay.addEventListener("click", () => {
        batchWindow.hidden = true;
        overlay.hidden = true;
    });
    
    document.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Escape") {
            batchWindow.hidden = true;
            overlay.hidden = true;
        }
    });
    
    document.addEventListener("click", () => {
        if (!prodMenu.hidden) prodMenu.hidden = true;
        if (!batchMenu.hidden) batchMenu.hidden = true;
    });
    
    prodMenu.addEventListener("click", (event: PointerEvent) => {
        const item = (event.target as HTMLElement).closest<HTMLButtonElement>(".row_menu_item");
        if (!activeInventoryRow || !item) return;
        
        switch (item.getAttribute("data-action")) {
            case "enable_reorder":
                const inp1 = activeInventoryRow.cells[8].querySelector("input");
                if (inp1) {
                    inp1.disabled = false;
                    inp1.focus();
                    inp1.select();
                }
                break;
                
            case "enable_expiry":
                const inp2 = activeInventoryRow.cells[9].querySelector("input");
                if (inp2) {
                    inp2.disabled = false;
                    inp2.focus();
                    inp2.select();
                }
            break;
        }
    });
    
    batchMenu.addEventListener("click", async (event: PointerEvent) => {
        const item = (event.target as HTMLElement).closest<HTMLButtonElement>(".row_menu_item");
        if (!item || !activeBatch) return;
        
        batchMenu.hidden = true;
        switch (item.getAttribute("data-action")) {
            case "disable_batch":
                try {
                    await disableBatch(activeBatch.id);
                    activeBatch.row.remove();
                    loadData('');
                } catch (err) {
                    alert(err);
                }
                break;
            
            case "change_price":
                const inp1 = activeBatch.row.cells[3].querySelector("input");
                if (inp1) {
                    inp1.disabled = false;
                    inp1.focus()
                    inp1.select();
                }
                break;
        }
    });
}

/**
 * Fetches matching products from the backend, populates the main inventory table,
 * attaches double-click batch drill-down handlers, and updates total valuation and count displays.
 *
 * @param text - Substring search query (pass `""` to load all active products).
 */
async function loadData(text:string): Promise<void> {
    const prodRows = await inventoryGetProducts(text);
    
    productTableBody.innerHTML = '';
    let total = Decimal('0');
    
    prodRows.forEach((prodRow) => {
        const invTableRow = productTableBody.insertRow()
        prodRowBuilder(invTableRow, prodRow);
        
        total = total.add(Decimal(prodRow.total_value));
        
        invTableRow.addEventListener("dblclick", async () => {
            batchWindow.hidden = false;
            overlay.hidden = false;
            batchTbody.innerHTML = '';
            
            const batchRows = await inventoryGetBatches(prodRow.prod_id);
            
            batchRows.forEach((batchRow) => {
                const batchTableRow = batchTbody.insertRow();
                batchRowBuilder(batchTableRow, batchRow)
            });
        });
    });
    
    mustGet<HTMLSpanElement>("#sum_value").innerText = `Rs. ${total.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
    mustGet<HTMLSpanElement>("#sum_products").innerText = String(prodRows.length);
}

// [start]============================================[Ui builder functions]======================================================
/**
 * Populates an inventory table row with product details, inline editable inputs
 * for reorder level and expiry warning days, admin action controls, and status row styling.
 *
 * @param invTableRow - Target `<tr>` element to populate.
 * @param prodRow - Product inventory record containing display and threshold values.
 */
function prodRowBuilder(invTableRow: HTMLTableRowElement, prodRow: InventoryProductRow) {
    invTableRow.insertCell().innerText = String(prodRow.prod_id);
    invTableRow.insertCell().innerText = prodRow.prod_type === "gro" ? "Grocery" : "Medicine";
    invTableRow.insertCell().innerText = prodRow.name;
    invTableRow.insertCell().innerText = prodRow.generic_name ? prodRow.generic_name : '-';
    invTableRow.insertCell().innerText = prodRow.company ? prodRow.company : '-';
    invTableRow.insertCell().innerText = prodRow.form ? prodRow.form : '-';
    invTableRow.insertCell().innerText = prodRow.strength ? prodRow.strength : '-';
    invTableRow.insertCell().innerText = formatQuantity(new Decimal(prodRow.stock));
    
    const reorderLevelInput = inputBuilder(prodRow.reorder_level);
    reorderLevelInput.addEventListener("blur", async () => {
        const value = parseInt(reorderLevelInput.value);
        if (isNaN(value)) {
            reorderLevelInput.value = formatQuantity(new Decimal(prodRow.reorder_level));
            reorderLevelInput.disabled = true;
            return;
        }
        try {
            await updateReorderLevel(prodRow.prod_id, reorderLevelInput.value);
        } catch (err) {
            alert("Enter a valid value for Reorder level.");
        }
    });
    invTableRow.insertCell().appendChild(reorderLevelInput);
    
    const expiryWarningInput = inputBuilder(String(prodRow.expiry_warning_days));
    expiryWarningInput.addEventListener("input", async () => {
        const value = parseInt(expiryWarningInput.value);
        if (isNaN(value)) {
            expiryWarningInput.value = String(prodRow.expiry_warning_days);
            expiryWarningInput.disabled = true;
            return;
        }
        try {
            await updateExpiryWarning(prodRow.prod_id, parseInt(expiryWarningInput.value));
        } catch (err) {
            alert("Enter a valid value for Expiry warning days.");
        }
    });
    invTableRow.insertCell().appendChild(expiryWarningInput);
    
    if (isAdmin(user)) {
        invTableRow.insertCell().appendChild(inventoryOptionButton());  
    }
    
    const cls = prodRowColorPicker(prodRow);
    
    if (cls) {
        invTableRow.classList.add(cls);   
        invTableRow.title = LABELS[cls];  
    }
    
    invTableRow.setAttribute("data-id", String(prodRow.prod_id));
}

/**
 * Populates a batch table row inside the drill-down modal with batch details,
 * an inline editable selling price input, admin action controls, and expiration highlighting.
 *
 * @param batchTableRow - Target `<tr>` element to populate.
 * @param batchRow - Batch record containing pricing, stock, and expiration metadata.
 */
function batchRowBuilder(batchTableRow: HTMLTableRowElement, batchRow: InventoryBatchRow): void {
    batchTableRow.insertCell().innerText = String(batchRow.batch_id);
    batchTableRow.insertCell().innerText = batchRow.batch_number;
    batchTableRow.insertCell().innerText = formatMoney(new Decimal(batchRow.unit_bought_price));
    
    const unitPriceInput = inputBuilder(batchRow.unit_sell_price);
    unitPriceInput.addEventListener("blur", async () => {
        const parsedValue = parseInt(unitPriceInput.value);
        if (isNaN(parsedValue)) {
            unitPriceInput.value = formatMoney(new Decimal(batchRow.unit_sell_price));
            unitPriceInput.disabled = true;
            return;
        }
        try {
            await updateUnitPrice({ batch_id: batchRow.batch_id, price: unitPriceInput.value });
        } catch (err) {
            alert("Enter a valid value for unit price.");
        }
    });
    
    batchTableRow.insertCell().appendChild(unitPriceInput);
    batchTableRow.insertCell().innerText = batchRow.expiry_date;
    
    const remainingDaysCell = batchTableRow.insertCell();
    remainingDaysCell.innerText = String(batchRow.remaining);
    
    batchTableRow.insertCell().innerText = batchRow.current_stock;
    
    if (isAdmin(user)) batchTableRow.insertCell().appendChild(batchOptionButton(batchRow.batch_id, batchTableRow));
    
    const cls = batchRowColorPicker(batchRow);
    if (cls) {
        batchTableRow.classList.add(cls);
        remainingDaysCell.classList.add("danger");
    }
}

/**
 * Builds the action menu trigger button (`⋯`) for a product row and positions
 * the product context menu below the button on click.
 *
 * @returns Configured `<button>` element for opening product row options.
 */
function inventoryOptionButton(): HTMLButtonElement {
    const button = document.createElement("button");
    button.classList.add("row_menu_btn");
    button.type = "button";
    button.innerHTML = "&#8943;";
    button.setAttribute("aria-label", "Item options");
    
    button.addEventListener("click", (event: PointerEvent) => {
        event.stopPropagation();
        activeInventoryRow = button.closest("tr");
        
        const rect = button.getBoundingClientRect();
        
        prodMenu.hidden = false;
        prodMenu.style.top = `${rect.bottom + 4}px`;
        prodMenu.style.left = `${rect.right - prodMenu.offsetWidth}px`
    });
    return button;
}

/**
 * Creates a disabled text `<input>` pre-filled with `value` for inline table editing.
 * Filters non-numeric input via {@link inputFilter} and commits edits on `Enter`.
 *
 * @param value - Initial string value to populate the input with.
 * @returns Configured `<input>` element.
 */
function inputBuilder(value: string) {
    const input = document.createElement("input");
    input.type = "text";
    input.value = value;
    input.disabled = true;
    
    input.addEventListener("input", () => inputFilter(input));
    
    input.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Enter") input.blur();
    });
    
    return input;
}

/**
 * Builds the action menu trigger button (`⋯`) for a batch row and positions
 * the batch context menu below the button on click.
 *
 * @param batch_id - Unique database identifier of the associated batch.
 * @param row - Table row element representing the batch in the DOM.
 * @returns Configured `<button>` element for opening batch row options.
 */
function batchOptionButton(batch_id: number, row: HTMLTableRowElement) {
    const button = document.createElement("button");
    button.classList.add("row_menu_btn");
    button.type = "button";
    button.innerHTML = "&#8943;";
    button.setAttribute("aria-label", "Batch options");
    
    button.addEventListener("click", (event: PointerEvent) => {
        event.stopPropagation();
        activeBatch = { id: batch_id, row };
        const rect = button.getBoundingClientRect();
        batchMenu.hidden = false;
        batchMenu.style.top = `${rect.bottom + 4}px`;
        batchMenu.style.left = `${rect.right - batchMenu.offsetWidth}px`;
    });
    
    return button
}

// [end]==============================================[Ui builder functions]======================================================


// [start]==================================================[invokes]=======================================================

/**
 * Invokes the backend `inventory_get_product` command to retrieve filtered active products.
 *
 * @param text - Substring search filter matched against product name, generic name, or company.
 * @returns A promise resolving to an array of {@link InventoryProductRow} records.
 * @throws Rejects if the user is not logged in or the database query fails.
 */
function inventoryGetProducts(text: string): Promise<InventoryProductRow[]> {
	return invoke<InventoryProductRow[]>("inventory_get_product", { text: text });
}

/**
 * Invokes the backend `inventory_get_batches` command to fetch all active batches for a product.
 *
 * @param prodId - Unique database identifier of the parent product.
 * @returns A promise resolving to an array of {@link InventoryBatchRow} records.
 * @throws Rejects if the user is not logged in or the database query fails.
 */
function inventoryGetBatches(prodId: number): Promise<InventoryBatchRow[]> {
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
function updateReorderLevel(prod_id: number, value: string): Promise<void> {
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
function updateExpiryWarning(prod_id: number, value: number): Promise<void> {
	return invoke("update_expiry_warning", { prodId: prod_id, value: value });
}

/**
 * Invokes the backend `disable_batch` command to soft-delete an active batch.
 *
 * @param batch_id - Unique database identifier of the batch to disable.
 * @returns A promise that resolves once the database update commits.
 * @throws Rejects if the user lacks admin privileges or the batch is not found/already disabled.
 */
function disableBatch(batch_id: number): Promise<void> {
    return invoke("disable_batch", { batchId: batch_id });
}

/**
 * Invokes the backend `update_price` command to update a batch's unit selling price.
 *
 * @param details - {@link UnitPriceChangeData} payload containing the target `batch_id` and new `price`.
 * @returns A promise that resolves once the database update commits.
 * @throws Rejects if the user lacks admin privileges or the database update errors.
 */
function updateUnitPrice(details: UnitPriceChangeData): Promise<void> {
    return invoke("update_price", { details: details });
}

// [end]====================================================[invokes]=======================================================