import Decimal from "decimal.js";
import { inputFilter, mustGet } from "../utilities";
import { cart } from "./cart";


export interface BillingProductRow {
    prod_id: number,
    prod_type: string,
    name: string,
    in_expiry_period: boolean,
    low_stock: boolean,
    generic_name: string | null,
    company: string | null,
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
    const tableRow = tableBody.insertRow();
    
    tableRow.insertCell().innerText = String(prodRow.prod_id);
    tableRow.insertCell().innerText = prodRow.prod_type === "gro" ? "Grocery" : "Medicine";
    
    const nameCell = tableRow.insertCell();
    nameCell.innerText = prodRow.name;
    nameCell.title = `${prodRow.name} ${toString(prodRow.generic_name)} ${toString(prodRow.company)} ${toString(prodRow.form)} ${toString(prodRow.strength)}`;
    
    tableRow.insertCell().innerText = `Rs. ${batchRow.unit_sell_price}`;
    
    const input = inputBuilder();
    tableRow.insertCell().appendChild(input);
    input.focus();
    input.select();
    
    const totalCell = tableRow.insertCell();
    
    cart.add({
        batch_id: batchRow.batch_id,
        bought_quantity: input.value,
        name: `${toString(prodRow.name)} ${toString(prodRow.generic_name)} ${toString(prodRow.company)} ${toString(prodRow.strength)}`,
        unit_price: batchRow.unit_sell_price
    });
    
    input.addEventListener("blur", () => {
        const parsedValue = parseFloat(input.value);
        if (isNaN(parsedValue) || parsedValue <= 0.0 || input.value.trim() === '') input.value = '1';
        
        const quantity = new Decimal(input.value);
        if (quantity.greaterThan(new Decimal(batchRow.current_stock))) {
            input.focus();
            input.select();
            return
        }
        totalCell.innerText = `${quantity.times(new Decimal(batchRow.unit_sell_price)).toFixed(2)}`;
        input.disabled = true;
        cart.updateQuantity(batchRow.batch_id, input.value);
    });
    
    tableRow.insertCell().appendChild(optionButtonBuilder());
    tableRow.setAttribute("data-id", String(batchRow.batch_id));
}

function inputBuilder() {
    const input = document.createElement("input");
    input.type = "text";
    input.value = '1';
    input.addEventListener("input", () => inputFilter(input));
    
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