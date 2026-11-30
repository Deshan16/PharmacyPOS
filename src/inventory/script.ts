import Decimal from "decimal.js";
import { batchRowColorPicker, inputFilter, LABELS, mustGet, prodRowColorPicker } from "../utilities";
import { isAdmin, requireUser } from "../auth";
import { invoke } from "@tauri-apps/api/core";

interface InventoryProductRow {
    prod_id: number,
    prod_type: string,
    name: string,
    reorder_level: string,
    stock: string,
    in_expiry_period: boolean,
    low_stock: boolean,
    expiry_warning_days: number,
    total_value: string,
    // Medicine Specific Attributes.
    generic_name: string | null,
    company: string | null,
    strength: string | null,
    form: string | null,
}

interface InventoryBatchRow {
    batch_id: number,
    batch_number: string,
    unit_bought_price: string,
    unit_sell_price: string,
    expiry_date: string,
    current_stock: string,
    remaining: number,
    in_expiry_period: boolean
}

interface UnitPriceChangeData {
    batch_id: number,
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

init(); // init

function init(): void {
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

function prodRowBuilder(invTableRow: HTMLTableRowElement, prodRow: InventoryProductRow) {
    invTableRow.insertCell().innerText = String(prodRow.prod_id);
    invTableRow.insertCell().innerText = prodRow.prod_type === "gro" ? "Grocery" : "Medicine";
    invTableRow.insertCell().innerText = prodRow.name;
    invTableRow.insertCell().innerText = prodRow.generic_name ? prodRow.generic_name : '-';
    invTableRow.insertCell().innerText = prodRow.company ? prodRow.company : '-';
    invTableRow.insertCell().innerText = prodRow.form ? prodRow.form : '-';
    invTableRow.insertCell().innerText = prodRow.strength ? prodRow.strength : '-';
    invTableRow.insertCell().innerText = prodRow.stock;
    
    const reorderLevelInput = inputBuilder(prodRow.reorder_level);
    reorderLevelInput.addEventListener("blur", async () => {
        const value = parseInt(reorderLevelInput.value);
        if (isNaN(value)) {
            reorderLevelInput.value = prodRow.reorder_level;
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

function batchRowBuilder(batchTableRow: HTMLTableRowElement, batchRow: InventoryBatchRow): void {
    batchTableRow.insertCell().innerText = String(batchRow.batch_id);
    batchTableRow.insertCell().innerText = batchRow.batch_number;
    batchTableRow.insertCell().innerText = batchRow.unit_bought_price;
    
    const unitPriceInput = inputBuilder(batchRow.unit_sell_price);
    unitPriceInput.addEventListener("blur", async () => {
        const parsedValue = parseInt(unitPriceInput.value);
        if (isNaN(parsedValue)) {
            unitPriceInput.value = batchRow.unit_sell_price;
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

function inventoryGetProducts(text: string): Promise<InventoryProductRow[]> {
	return invoke<InventoryProductRow[]>("inventory_get_product", { text: text });
}

function inventoryGetBatches(prodId: number): Promise<InventoryBatchRow[]> {
	return invoke<InventoryBatchRow[]>("inventory_get_batches", { prodId: prodId });
}

function updateReorderLevel(prod_id: number, value: string): Promise<void> {
	return invoke("update_reorder_level", { prodId: prod_id, value: value });
}

function updateExpiryWarning(prod_id: number, value: number): Promise<void> {
	return invoke("update_expiry_warning", { prodId: prod_id, value: value });
}

function disableBatch(batch_id: number): Promise<void> {
    return invoke("disable_batch", { batchId: batch_id });
}

function updateUnitPrice(details: UnitPriceChangeData): Promise<void> {
    return invoke("update_price", { details: details });
}

// [end]====================================================[invokes]=======================================================