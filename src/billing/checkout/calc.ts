import Decimal from "decimal.js";

export type PaymentMethod = "cash" | "card" | "qr" | "online";
export type DiscountType = "amount" | "percent";

export interface CheckoutInput {
    subtotal: Decimal,
    method: PaymentMethod,
    discountOn: boolean,
    discountType: DiscountType,
    /** Text typed in the discount box */
    discountText: string
    /** Text typed in paid box */
    paidText: string
}

export type PaidStatus = "not_needed" | "missing" | "too_low" | "ok";

export interface CheckoutResult {
    discount: Decimal,
    payable: Decimal,
    paid: Decimal | null,
    change: Decimal | null,
    paidStatus: PaidStatus,
    canComplete: boolean
}

export function parseDecimal(text: string): Decimal | null {
    if (text.trim() === '') return null;
    try {
        return new Decimal(text);
    } catch (err) {
        return null;
    }
}

export function calculateDiscount(subtotal: Decimal, type: DiscountType, text: string): Decimal {
    const value = parseDecimal(text);
    if (value === null || value.isNegative()) return new Decimal(0);
    const raw = type === "percent" ? subtotal.times(value).div(100) : value;
    return Decimal.min(raw, subtotal).toDecimalPlaces(2);
}

export function calculateCheckout(input: CheckoutInput): CheckoutResult {
    const { subtotal, method } = input;
    
    const discount = canDiscount(method, subtotal) && input.discountOn ? 
            calculateDiscount(subtotal, input.discountType, input.discountText) : new Decimal(0);
    const payable = subtotal.minus(discount);
    
    if (method === "card" || method === "qr" || method === "online") {
        return { discount, payable, paid: null, change: null, paidStatus: "not_needed", canComplete: subtotal.gt(0) };
    }
    
    const paid = parseDecimal(input.paidText);
    if (paid === null) {
        return { discount, payable, paid: null, change: null, paidStatus: "missing", canComplete: false };
    }
    
    const change = paid.minus(payable);
    if (change.isNegative()) {
        return { discount, payable, paid, change: null, paidStatus: "too_low", canComplete: false };
    }
    
    return { discount, payable, paid, change, paidStatus: "ok", canComplete: subtotal.gt(0) };
}

export function canDiscount(method: PaymentMethod, subtotal: Decimal): boolean {
    if (method === "cash" || method === "online") return true;
    return method === "qr" && subtotal.lt(5000);
}