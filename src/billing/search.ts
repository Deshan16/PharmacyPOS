import { invoke } from "@tauri-apps/api/core";
import { batchRowColorPicker, LABELS, mustGet, prodRowColorPicker } from "../utilities";
import { createPopup } from "./popups";
import { BillingBatchRow, BillingProductRow } from "./billing_table";

export interface SearchOptions {
    onPick: (prodRow: BillingProductRow, batchRow: BillingBatchRow) => void;
}

const searchWindow = mustGet<HTMLDivElement>(".search_window");
const searchText = mustGet<HTMLInputElement>("#search_text");
const clearButton = mustGet<HTMLButtonElement>("#clear");
const productTableBox = mustGet<HTMLDivElement>(".search_table_box");
const productTableBody = mustGet<HTMLTableSectionElement>(".search_table tbody");
const batchTableBox = mustGet<HTMLDivElement>(".search_batch_results");
const batchTableBody = mustGet<HTMLTableSectionElement>("#batch_table tbody");


const searchPopup = createPopup(searchWindow, { dismissible: true, onClose: resetSearch });

// Every search / batch lookup gets a number. When an answer arrives and its number is no
// longer the latest, a newer request was made meanwhile, so the old answer is thrown away.
let productRequest = 0;
let batchRequest = 0;

const DEBOUNCE_MS = 300;
let searchTimer: number | undefined;


export function initSearch(options: SearchOptions): void {
    mustGet<HTMLTableRowElement>(".add_row").addEventListener("click", () => {
        searchPopup.open();
        searchText.focus();
    });
    
    searchText.addEventListener("input", () => {
        productTableBox.hidden = searchText.value === '';
        clearButton.hidden = searchText.value === '';
        scheduleSearch(options);
    });
    
    clearButton.addEventListener("click", () => {
        resetSearch();
        searchText.focus();
    });
}

/** Waits for typing to pause before asking the backend. */
function scheduleSearch(options: SearchOptions): void {
    window.clearTimeout(searchTimer);
    productRequest++;                             // an answer still on its way is for old input
    batchRequest++;                               // batches shown belong to the old list
    batchTableBox.hidden = true;
    batchTableBody.innerHTML = '';
    
    const text = searchText.value;
    if (text.trim() === '') {                     // nothing typed: nothing to look up
        productTableBody.innerHTML = '';
        return;
    }
    searchTimer = window.setTimeout(() => void loadSearchData(text, options), DEBOUNCE_MS);
}

async function loadSearchData(text: string, options: SearchOptions): Promise<void> {
    const requestId = ++productRequest;
    
    try {
        const searchProdRows = await getProducts(text);
        if (requestId !== productRequest) return;       // a newer search was started
        
        productTableBody.innerHTML = '';
        searchProdRows.forEach((prodRow) => {
            const prodTableRow = productTableBody.insertRow();
            prodRowBuilder(prodTableRow, prodRow);
            prodTableRow.addEventListener("click", () => void loadBatches(prodRow, options));
        });
    } catch (err) {
        if (requestId === productRequest) alert(err);
    }
}

async function loadBatches(prodRow: BillingProductRow, options: SearchOptions): Promise<void> {
    const requestId = ++batchRequest;
    batchTableBox.hidden = false;
    batchTableBody.innerHTML = '';
    
    try {
        const searchBatchRows = await getBatches(prodRow.prod_id);
        if (requestId !== batchRequest) return;         // another product was clicked meanwhile
        
        searchBatchRows.forEach((batchRow) => {
            const batchTableRow = batchTableBody.insertRow();
            batchRowBuilder(batchTableRow, batchRow);
            batchTableRow.addEventListener("click", () => {
                searchPopup.close();
                options.onPick(prodRow, batchRow);
            });
        });
    } catch (err) {
        if (requestId === batchRequest) alert(err);
    }
}

function prodRowBuilder(prodTableRow: HTMLTableRowElement, prodRow: BillingProductRow): void {
    prodTableRow.insertCell().innerText = String(prodRow.prod_id);
    prodTableRow.insertCell().innerText = prodRow.prod_type === "gro" ? "Grocery" : "Medicine";
    prodTableRow.insertCell().innerText = prodRow.name;
    prodTableRow.insertCell().innerText = prodRow.brand_name ? prodRow.brand_name : '-';
    prodTableRow.insertCell().innerText = prodRow.form ? prodRow.form : '-';
    prodTableRow.insertCell().innerText = prodRow.strength ? prodRow.strength : '-';
    
    const cls = prodRowColorPicker(prodRow);
    if (cls) {
        prodTableRow.classList.add(cls);
        prodTableRow.title = LABELS[cls];
    }
}

function batchRowBuilder(batchTableRow: HTMLTableRowElement, batchRow: BillingBatchRow): void {
    batchTableRow.insertCell().innerText = String(batchRow.batch_id);
    batchTableRow.insertCell().innerText = batchRow.batch_number;
    batchTableRow.insertCell().innerText = batchRow.unit_sell_price;
    batchTableRow.insertCell().innerText = batchRow.expiry_date;
    const remainingDaysCell = batchTableRow.insertCell();
    remainingDaysCell.innerText = String(batchRow.remaining);
    batchTableRow.insertCell().innerText = batchRow.current_stock;
    
    const cls = batchRowColorPicker(batchRow);
    if (cls) {
        batchTableRow.classList.add(cls);
        batchTableRow.title = LABELS[cls];
        remainingDaysCell.classList.add("danger");
    }
}

function resetSearch() {
    window.clearTimeout(searchTimer);             // drop a search that has not been sent yet
    productRequest++;                             // drop answers that are still on their way
    batchRequest++;
    searchText.value = '';
    productTableBody.innerHTML = '';              // never show old results on the next search
    productTableBox.hidden = true;
    clearButton.hidden = true;
    batchTableBox.hidden = true;
}

function getProducts(text: string) {
    return invoke<BillingProductRow[]>("billing_get_product", { text });
}   

function getBatches(prodId: number) {
    return invoke<BillingBatchRow[]>("billing_get_batches", { prodId });
}