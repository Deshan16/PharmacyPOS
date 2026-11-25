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


export function initSearch(options: SearchOptions): void {
    mustGet<HTMLTableRowElement>(".add_row").addEventListener("click", () => {
        searchPopup.open();
        searchText.focus();
    });
    
    searchText.addEventListener("input", () => {
        productTableBox.hidden = searchText.value === '';
        clearButton.hidden = searchText.value === '';
        void loadSearchData(searchText.value, options);
    });
    
    clearButton.addEventListener("click", () => {
        resetSearch();
        searchText.focus();
    });
}

async function loadSearchData(text: string, options: SearchOptions): Promise<void> {
    try {
        const searchProdRows = await getProducts(text);
        productTableBody.innerHTML = '';
        searchProdRows.forEach((prodRow) => {
            const prodTableRow = productTableBody.insertRow();
            prodRowBuilder(prodTableRow, prodRow);
            prodTableRow.addEventListener("click", async () => {
                batchTableBox.hidden = false;
                batchTableBody.innerHTML = '';
                const searchBatchRows = await getBatches(prodRow.prod_id);
                searchBatchRows.forEach((batchRow) => {
                    const batchTableRow = batchTableBody.insertRow();
                    batchRowBuilder(batchTableRow, batchRow);
                    batchTableRow.addEventListener("click", () => {
                        searchPopup.close();
                        options.onPick(prodRow, batchRow);
                    });
                });
            });
        });
    } catch (err) {
        alert(err);
    }
}

function prodRowBuilder(prodTableRow: HTMLTableRowElement, prodRow: BillingProductRow): void {
    prodTableRow.insertCell().innerText = String(prodRow.prod_id);
    prodTableRow.insertCell().innerText = prodRow.prod_type === "gro" ? "Grocery" : "Medicine";
    prodTableRow.insertCell().innerText = prodRow.name;
    prodTableRow.insertCell().innerText = prodRow.generic_name ? prodRow.generic_name : '-';
    prodTableRow.insertCell().innerText = prodRow.company ? prodRow.company : '-';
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
    searchText.value = '';
    productTableBox.hidden = true;
    clearButton.hidden = true;
    batchTableBox.hidden = true;
}

const getProducts = (text: string) => {
    return invoke<BillingProductRow[]>("billing_get_product", { text });
}   

const getBatches = (prodId: number) => {
    return invoke<BillingBatchRow[]>("billing_get_batches", { prodId });
}