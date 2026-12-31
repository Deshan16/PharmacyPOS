import Decimal from "decimal.js";

/**
 * Line item payload sent to the Rust `add_order` command and used for receipt rendering.
 */
export interface OrderItem {
	batch_id: number;
	/** Decimal string representation to preserve precision across the Tauri IPC boundary. */
	bought_quantity: string;
	/** Display name used by the cart, the PDF receipt and backend error messages. */
	name: string;
	/** Unit price the cashier saw. The backend checks it against the database price before saving. */
	unit_price: string;
}

/**
 * Complete checkout payload submitted to the Rust `add_order` command.
 */
export interface Order {
	/** Decimal string representation of the final order total. */
	total_amount: string;
	/** Decimal string representation of the applied discount. */
	discount: string;
	payment_method: string;
	/** Money handed over. The backend checks that cash covers the bill; it is saved for the receipt. */
	amount_paid: string;
	status: string;
	/** Typed in the checkout window; `null` when left blank (receipt prints "Walk-In Customer"). */
	customer_name: string | null;
	/** Typed in the checkout window; `null` when left blank. */
	customer_mobile: string | null;
	items: OrderItem[];
}


/**
 * Receipt metadata returned by the Rust `add_order` command after database commit.
 */
export interface PaymentLine {
	amount: string;
	payment_method: string;
	/** `YYYY-MM-DD` */
	paid_date: string;
}

export interface OrderInfo {
	/** Money handed over; `null` for sales made before it was saved. */
	amount_paid: string | null;
	payments: PaymentLine[];
	order_id: number;
	/** Server-recorded date formatted as `YYYY-MM-DD`. */
	order_date: string;
	/** Server-recorded time formatted as `HH:MM:SS`. */
	order_time: string;
	/** Username of the signed-in user who made the sale. */
	cashier: string;
}

let items: OrderItem[] = [];
const listeners = new Set<() => void>();

function notify(): void {
    listeners.forEach((listener) => listener());
}

export const cart = {
    get items(): readonly OrderItem[] {
        return items;
    },
    
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => listeners.delete(listener);
    },
    
    has(batch_id: number): boolean {
        return items.some((item) => item.batch_id === batch_id);
    },
    
    add(item: OrderItem): void {
        // One line per batch: the same batch can never be in the cart twice.
        if (items.some((existing) => existing.batch_id === item.batch_id)) return;
        items.push(item);
        notify();
    },
    
    remove(batch_id: number): void {
        items = items.filter((item) => item.batch_id !== batch_id);
        notify();
    },
    
    updateQuantity(batch_id: number, quantity: string): void {
        const item = items.find((item) => item.batch_id === batch_id);
        if (!item) return;
        
        item.bought_quantity = quantity;
        notify();
    },
    
    clear(): void {
        items = [];
        notify();
    },
    
    totalValue(): Decimal {
        let total = new Decimal(0);
        items.forEach((item) => {
            total = total.add(new Decimal(item.bought_quantity).times(new Decimal(item.unit_price)));
        });
        return total.toDecimalPlaces(2);
    }
}