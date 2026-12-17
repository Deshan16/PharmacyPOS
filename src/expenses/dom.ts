/** Small DOM helpers used across the page. */

import { inputFilter, mustGet } from "../utilities";

const pageMessage = mustGet<HTMLParagraphElement>("#page_msg");

export function showPageError(text: string): void {
    pageMessage.textContent = text;
    pageMessage.hidden = false;
}

export function hidePageError(): void {
    pageMessage.hidden = true;
}

export function setFieldError(input: HTMLInputElement | HTMLSelectElement, errorEl: HTMLElement, message: string | null): void {
    errorEl.hidden = message === null;
    errorEl.textContent = message ?? "";
    input.classList.toggle("invalid", message !== null);
}

export function filterAmount(input: HTMLInputElement): void {
    inputFilter(input);
    const [whole, decimals] = input.value.split(".");
    if (decimals !== undefined) input.value = `${whole}.${decimals.slice(0, 2)}`;
}

export function textCell(row: HTMLTableRowElement, text: string | null, className = ""): HTMLTableCellElement {
    const cell = row.insertCell();
    cell.className = className || (text ? "" : "muted_cell");
    cell.textContent = text ?? "—";
    return cell;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
}

export function smallButton(text: string, primary = false): HTMLButtonElement {
    const button = element("button", primary ? "btn btn_primary small_btn" : "btn small_btn", text);
    button.type = "button";
    return button;
}

export function inlineInput(type: "text" | "date", value: string): HTMLInputElement {
    const input = element("input", "inline_input");
    input.type = type;
    input.value = value;
    return input;
}
