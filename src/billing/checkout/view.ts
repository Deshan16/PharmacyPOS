import Decimal from "decimal.js";
import { formatMoney, inputFilter, mustGet } from "../../utilities";
import { cart, Order, OrderInfo } from "../cart";
import { createPopup } from "../popups";
import { calculateCheckout, canDiscount, CheckoutInput, CheckoutResult, DiscountType, PaymentMethod } from "./calc";
import { invoke } from "@tauri-apps/api/core";
import { makeReceipts, saveReceipt } from "../receipt";

const STATUS_COMPLETE = "completed";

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
const payLaterButton = mustGet<HTMLButtonElement>("#pay_later");
const customerName = mustGet<HTMLInputElement>("#customer_name");
const customerMobile = mustGet<HTMLInputElement>("#customer_mobile");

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
    
    customerMobile.addEventListener("input", () => {
        // Only characters a phone number can have: digits, +, - and spaces.
        customerMobile.value = customerMobile.value.replace(/[^0-9+\-\s]/g, '');
        renderCheckout();
    });
    
    discountToggle.addEventListener("change", renderCheckout);
    discountType.addEventListener("change", renderCheckout);
    paymentMethod.addEventListener("change", () => {
        amountInput.value = '';
        renderCheckout()
    });
    
    nextCustomerButton.addEventListener("click", () => completeSale(false));
    payLaterButton.addEventListener("click", () => completeSale(true));
    customerName.addEventListener("input", renderCheckout);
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

/** The mobile number is optional. When typed it must be 7 to 15 digits, with an optional leading +. */
function isMobileValid(text: string): boolean {
    const value = text.trim();
    if (value === '') return true;
    return /^\+?\d{7,15}$/.test(value.replace(/[\s-]/g, ''));
}

/** Blank text becomes `null`, which the backend stores as NULL. */
function optionalText(text: string): string | null {
    const value = text.trim();
    return value === '' ? null : value;
}

function renderCheckout(): CheckoutResult {
    const method = paymentMethod.value as PaymentMethod;
    
    const isCash = method === "cash";
    amountInput.disabled = !isCash;
    
    const allowed = canDiscount(method, cart.totalValue());
    
    discountToggle.disabled = !allowed;
    if (!allowed) {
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
    
    const mobileBad = !isMobileValid(customerMobile.value);
    customerMobile.classList.toggle("invalid", mobileBad);
    nextCustomerButton.disabled = saving || !result.canComplete || mobileBad;
    const paidInFull = result.paid !== null && result.paid.gte(result.payable);
    // A discount is added when a pay later bill is settled, not now.
    payLaterButton.disabled = saving || result.discount.gt(0) || mobileBad || customerName.value.trim() === '' || paidInFull || !result.payable.gt(0);
    
    return result;
}

function changeText(result: CheckoutResult): string {
    if (result.paidStatus === "too_low") return `Short by ${formatMoney(result.payable.minus(result.paid ?? 0))}`;
    return formatMoney(result.change ?? new Decimal(0));
}

function resetCheckout(): void {
    customerName.value = '';
    customerMobile.value = '';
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

async function completeSale(payLater: boolean): Promise<void> {
    if (saving) return;
    
    const result = renderCheckout();
    
    if (!isMobileValid(customerMobile.value)) return;
    if (payLater ? customerName.value.trim() === '' || result.discount.gt(0) : !result.canComplete) return;
    
    saving = true;
    nextCustomerButton.disabled = true;
    payLaterButton.disabled = true;
    
    try {
        const order: Order = {
            total_amount: cart.totalValue().toFixed(2),
            discount: result.discount.toFixed(2),
            payment_method: paymentMethod.value,
            status: payLater ? "pending" : STATUS_COMPLETE,
            // Pay later: the cash typed now is a part payment (0 when nothing was paid).
            amount_paid: (payLater ? (result.paid ?? new Decimal(0)) : (result.paid ?? result.payable)).toFixed(2),
            customer_name: optionalText(customerName.value),
            customer_mobile: optionalText(customerMobile.value),
            items: [...cart.items],
        };
        
        let orderInfo: OrderInfo;
        try {
            orderInfo = await addOrder(order);
        } catch (err) {
            // The sale was NOT saved. Keep the cart so the cashier can fix it and try again.
            alert(err);
            return;
        }
        
        // From here the sale IS saved in the database. Empty the cart right away, so a
        // problem with the receipt can never lead to the same bill being sold twice.
        cart.clear();
        closeCheckout();
        
        if (printReceipt.checked) {
            try {
                await saveReceipt(await makeReceipts(orderInfo, order), orderInfo.order_id);
            } catch (err) {
                alert(`Bill #${orderInfo.order_id} was saved, but its receipt could not be written: ${err}`);
            }
        }
    } finally {
        saving = false;
        resetCheckout();
    }
}


const addOrder = (order: Order) => {
    return invoke<OrderInfo>("add_order", { order });
}