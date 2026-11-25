import Decimal from "decimal.js";

/**
 * Line item payload sent to the Rust `add_order` command and used for receipt rendering.
 */
export interface OrderItem {
	batch_id: number;
	/** Decimal string representation to preserve precision across the Tauri IPC boundary. */
	bought_quantity: string;
	/** Display name used by the frontend cart and PDF receipt; ignored by backend checkout logic. */
	name: string;
	/** Formatted unit price string used by the frontend cart and PDF receipt; ignored by backend. */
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
	status: string;
	items: OrderItem[];
}


/**
 * Receipt metadata returned by the Rust `add_order` command after database commit.
 */
export interface OrderInfo {
	order_id: number;
	/** Server-recorded date formatted as `YYYY-MM-DD`. */
	order_date: string;
	/** Server-recorded time formatted as `HH:MM:SS`. */
	order_time: string;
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
    
    add(item: OrderItem): void {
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