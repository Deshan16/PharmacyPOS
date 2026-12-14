import Decimal from "decimal.js";
import { formatQuantity, inputFilter, mustGet } from "../utilities";
import { cart } from "./cart";


export interface BillingProductRow {
    prod_id: number,
    prod_type: string,
    name: string,
    in_expiry_period: boolean,
    low_stock: boolean,
    /** Brand name. (The generic name is `name`.) */
    brand_name: string | null,
    strength: string | null,
    form: string | null
}

export interface BillingBatchRow {
    batch_id: number,
    batch_number: string,
    unit_sell_price: string,
    expiry_date: string,
    current_stock: string,
    in_expiry_period: boolean,
    remaining: number
}

const tableBody = mustGet<HTMLTableSectionElement>("#billing_table tbody");
const optionMenu = mustGet<HTMLDivElement>("#row_menu");

let activeRow: HTMLTableRowElement | null = null;

export function initBillingTable(): void {
    cart.subscribe(() => {
        if (cart.items.length === 0) tableBody.innerHTML = '';
    });
    
    document.addEventListener("click", () => {
        optionMenu.hidden = true;
    });
    
    optionMenu.addEventListener("click", (event: PointerEvent) => {
        const item = (event.target as HTMLElement).closest<HTMLButtonElement>(".row_menu_item");
        
        if (!activeRow || !item) return;
        
        switch (item.getAttribute("data-action")) {
            case "remove":
                const batch_id = activeRow.getAttribute("data-id");
                if (batch_id) {
                    cart.remove(parseInt(batch_id));
                    activeRow.remove();
                    activeRow = null;
                }
                break;
        
            case "edit":
                const input = activeRow.cells[4].querySelector<HTMLInputElement>("input");
                if (input) {
                    input.disabled = false;
                    input.focus();
                    input.select();
                }
                break;
        }
        
        optionMenu.hidden = true;
    });
}

export function addRow(prodRow: BillingProductRow, batchRow: BillingBatchRow): void {
    const stock = new Decimal(batchRow.current_stock);
    if (stock.lte(0)) return;
    
    // This batch is already on the bill: jump to its quantity box instead of adding a second line.
    if (cart.has(batchRow.batch_id)) {
        const existingRow = tableBody.querySelector<HTMLTableRowElement>(`tr[data-id="${batchRow.batch_id}"]`);
        const existingInput = existingRow?.cells[4].querySelector<HTMLInputElement>("input");
        if (existingInput) {
            existingInput.disabled = false;
            existingInput.focus();
            existingInput.select();
        }
        return;
    }
    
    const tableRow = tableBody.insertRow();
    tableRow.setAttribute("data-id", String(batchRow.batch_id));
    
    tableRow.insertCell().innerText = String(prodRow.prod_id);
    tableRow.insertCell().innerText = prodRow.prod_type === "gro" ? "Grocery" : "Medicine";
    
    const nameCell = tableRow.insertCell();
    nameCell.innerText = prodRow.name;
    nameCell.title = `${billName(prodRow)} ${toString(prodRow.form)}`.trim();
    
    tableRow.insertCell().innerText = `Rs. ${batchRow.unit_sell_price}`;
    
    const unitPrice = new Decimal(batchRow.unit_sell_price);
    const firstQuantity = Decimal.min(new Decimal(1), stock);   // 1, or less if less is in stock
    
    const input = inputBuilder(stock, firstQuantity);
    tableRow.insertCell().appendChild(input);
    input.focus();
    input.select();
    
    const totalCell = tableRow.insertCell();
    totalCell.innerText = firstQuantity.times(unitPrice).toFixed(2);
    
    cart.add({
        batch_id: batchRow.batch_id,
        bought_quantity: input.value,
        name: billName(prodRow),
        unit_price: batchRow.unit_sell_price
    });
    
    // Runs when the cashier leaves the box (Enter, Tab or click away). The value is always
    // fixed up here, so what the row shows and what the cart holds can never differ.
    input.addEventListener("blur", () => {
        let quantity = parseQuantity(input.value);
        if (quantity === null || quantity.lte(0)) quantity = firstQuantity;
        if (quantity.gt(stock)) quantity = stock;
        
        input.value = quantity.toFixed();
        input.classList.remove("qty-limit");
        input.title = '';
        totalCell.innerText = quantity.times(unitPrice).toFixed(2);
        input.disabled = true;
        cart.updateQuantity(batchRow.batch_id, input.value);
    });
    
    tableRow.insertCell().appendChild(optionButtonBuilder());
}

/**
 * The product's name as it appears in the cart and on the receipt:
 * "Sitagliptin 50mg (Sitaglip)", or just "Sitagliptin" / "Rice" when there is no strength or brand.
 * (`name` is the generic name for a medicine.)
 */
function billName(prodRow: BillingProductRow): string {
    const main = [prodRow.name, prodRow.strength].filter(Boolean).join(" ");
    return prodRow.brand_name ? `${main} (${prodRow.brand_name})` : main;
}

function parseQuantity(text: string): Decimal | null {
    try {
        const value = new Decimal(text);
        return value.isFinite() ? value : null;
    } catch {
        return null;       // "", "." and other half-typed text
    }
}

/** While typing: digits and one dot only, and never more than what is in stock. */
function limitToStock(input: HTMLInputElement, stock: Decimal): void {
    const quantity = parseQuantity(input.value);
    const tooMany = quantity !== null && quantity.gt(stock);
    
    if (tooMany) input.value = stock.toFixed();
    input.classList.toggle("qty-limit", tooMany);
    input.title = tooMany ? `Only ${formatQuantity(stock)} in stock` : '';
}

function inputBuilder(stock: Decimal, firstQuantity: Decimal) {
    const input = document.createElement("input");
    input.type = "text";
    input.value = firstQuantity.toFixed();
    input.addEventListener("input", () => {
        inputFilter(input);
        limitToStock(input, stock);
    });
    
    input.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Enter") input.blur();
    });
    
    return input;
}

function optionButtonBuilder() {
    const button = document.createElement("button");
    button.classList.add("row_menu_btn");
    button.type = "button";
    button.innerHTML = "&#8943;";
    button.setAttribute("aria-label", "Item option");
    
    button.addEventListener("click", (event: PointerEvent) => {
        event.stopPropagation();
        activeRow = button.closest("tr");
        
        const rect = button.getBoundingClientRect();
        
        optionMenu.hidden = false;
        optionMenu.style.top = `${rect.bottom + 4}px`;
        optionMenu.style.left = `${rect.right - optionMenu.offsetWidth}px`;
    });
    
    return button;
}

const toString = (value: string | null) => {
	return `${value ? value : ''}`;
}