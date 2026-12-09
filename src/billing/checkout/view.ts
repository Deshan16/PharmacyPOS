import Decimal from "decimal.js";
import { formatMoney, inputFilter, mustGet } from "../../utilities";
import { cart, Order, OrderInfo } from "../cart";
import { createPopup } from "../popups";
import { calculateCheckout, CheckoutInput, CheckoutResult, DiscountType, PaymentMethod } from "./calc";
import { invoke } from "@tauri-apps/api/core";
import { makeReceipts, saveReceipt } from "../receipt";

const STATUS_COMPLETE = "complete";

const checkoutButton = mustGet<HTMLButtonElement>("#checkout");
const checkoutWindow = mustGet<HTMLDivElement>(".checkout_window");
const paymentMethod = mustGet<HTMLSelectElement>("#payment_method");
const amountInput = mustGet<HTMLInputElement>("#amount_paid");
const discountToggle = mustGet<HTMLInputElement>("#discount_toggle");
const discountRow = mustGet<HTMLDivElement>("#discount_row");
const discountType = mustGet<HTMLSelectElement>("#discount_type");
const discountInput = mustGet<HTMLInputElement>("#discount_value");
const discountSummaryRow = mustGet<HTMLDivElement>("#discount_summary_row");
const discountDisplay = mustGet<HTMLSpanElement>("#checkout_discount");
const itemCount = mustGet<HTMLSpanElement>("#checkout_items");
const totalLabel = mustGet<HTMLSpanElement>("#checkout_total");
const changeLabel = mustGet<HTMLSpanElement>("#change_amount");
const printReceipt = mustGet<HTMLInputElement>("#print_receipt");
const nextCustomerButton = mustGet<HTMLButtonElement>("#next_customer");

const checkoutPopup = createPopup(checkoutWindow);

let saving = false;

export function initCheckout(): void {
    checkoutButton.addEventListener("click", () => {
        renderCheckout();
        checkoutPopup.open();
    });
    
    mustGet<HTMLButtonElement>("#checkout_close").addEventListener("click", closeCheckout);
    
    mustGet<HTMLButtonElement>("#cancel_checkout").addEventListener("click", () => {
        cart.clear();
        closeCheckout();
    });
    
    amountInput.addEventListener("input", () => {
        inputFilter(amountInput);
        renderCheckout();
    });
    
    discountInput.addEventListener("input", () => {
        inputFilter(discountInput);
        renderCheckout();
    });
    
    discountToggle.addEventListener("change", renderCheckout);
    discountType.addEventListener("change", renderCheckout);
    paymentMethod.addEventListener("change", renderCheckout);
    
    nextCustomerButton.addEventListener("click", completeSale);
}

function readInput(): CheckoutInput {
    return {
        subtotal: cart.totalValue(),
        method: paymentMethod.value as PaymentMethod,
        discountOn: discountToggle.checked,
        discountType: discountType.value as DiscountType,
        discountText: discountInput.value,
        paidText: amountInput.value
    }
}

function renderCheckout(): CheckoutResult {
    const isCard = paymentMethod.value === "card";
    const qr = paymentMethod.value === "qr";
    
    amountInput.disabled = isCard || qr;
    discountToggle.disabled = isCard || qr;
    if (isCard || qr) {
        amountInput.value = '';
        discountToggle.checked = false;
        discountInput.value = '';
    }
    
    discountRow.hidden = !discountToggle.checked;
    discountSummaryRow.hidden = !discountToggle.checked;
    
    const result = calculateCheckout(readInput());
    itemCount.innerText = String(cart.items.length);
    discountDisplay.innerText = formatMoney(result.discount);
    totalLabel.innerText = formatMoney(result.payable);
    changeLabel.innerText = changeText(result);
    changeLabel.classList.toggle("payment-error", result.paidStatus === "too_low");
    nextCustomerButton.disabled = saving || !result.canComplete;
    
    return result;
}

function changeText(result: CheckoutResult): string {
    if (result.paidStatus === "too_low") return `Short by ${formatMoney(result.payable.minus(result.paid ?? 0))}`;
    return formatMoney(result.change ?? new Decimal(0));
}

function resetCheckout(): void {
    paymentMethod.value = "cash";
    amountInput.value = '';
    discountToggle.checked = false;
    discountType.value = "amount";
    discountInput.value = '';
    renderCheckout();
}

function closeCheckout(): void {
    checkoutPopup.close();
    resetCheckout();
}

async function completeSale(): Promise<void> {
    if (saving) return;
    
    const result = renderCheckout();
    
    if (!result.canComplete) return;
    
    saving = true;
    nextCustomerButton.disabled = true;
    
    try {
        const order: Order = {
            total_amount: cart.totalValue().toFixed(2),
            discount: result.discount.toFixed(2),
            payment_method: paymentMethod.value,
            status: STATUS_COMPLETE,
            items: [...cart.items],
        };
        
        const orderInfo = await addOrder(order);
        
        if (printReceipt.checked) {
            const paid = (result.paid ?? result.payable).toFixed(2);
            const change = (result.change ?? new Decimal(0)).toFixed(2);
            await saveReceipt(makeReceipts(orderInfo, order, paid, change), orderInfo.order_id);
        }
        
        cart.clear();
        closeCheckout();
    } catch (err) {
        alert(err);
    } finally {
        saving = false;
        resetCheckout();
    }
}


const addOrder = (order: Order) => {
    return invoke<OrderInfo>("add_order", { order });
}