import { formatMoney, mustGet } from "../utilities";
import { cart } from "./cart";

const grandTotal = mustGet<HTMLSpanElement>("#grand_total");
const checkoutButton = mustGet<HTMLButtonElement>("#checkout");
const cancelOrderButton = mustGet<HTMLButtonElement>("#cancel_order");

export function initBottomBar(): void {
    cart.subscribe(renderBottomBar);
    renderBottomBar();
}

function renderBottomBar(): void {
    grandTotal.innerText = formatMoney(cart.totalValue());
    checkoutButton.disabled = cart.items.length === 0;
    cancelOrderButton.disabled = cart.items.length === 0;
}