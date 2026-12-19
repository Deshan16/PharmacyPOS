/** Shapes sent to and received from the backend. */

/** One planned check of a new expense: how much, and the day it is meant to be written. */
export interface NewCheck {
    amount: string,
    planned_date: string,
}

export interface NewExpense {
    name: string,
    price: string,
    note: string | null,
    payment_method: "CASH" | "CHECK",
    company: string | null,
    invoice_number: string | null,
    credit_period_days: number | null,
    checks: NewCheck[],
    /** Cash paid later: the agreed day. `null`: paid now. */
    cash_pay_date: string | null,
}

export interface ExpenseCheck {
    check_id: number,
    exp_id: number,
    amount: string,
    /** The day this check is meant to be written, `YYYY-MM-DD`. */
    planned_date: string,
    /** `ALLOCATED`: planned, not written yet. `ISSUED`: written. */
    status: "ALLOCATED" | "ISSUED",
    check_number: string | null,
    issued_date: string | null,
    check_due_date: string | null,
    /** The day the written check was issued to the company; `null` while not issued. */
    handed_over_date: string | null,
}

/** A written check with a due date, and the expense it pays. */
export interface DueCheck {
    check_id: number;
    exp_id: number;
    amount: string;
    check_number: string | null;
    issued_date: string | null;
    check_due_date: string;
    /** The day it was issued to the company; `null` while not issued. */
    handed_over_date: string | null;
    name: string;
    company: string | null;
    invoice_number: string | null;
}

export interface ExpenseRow {
    exp_id: number,
    /** The bill type. */
    name: string,
    price: string,
    note: string | null,
    exp_time: string,
    added_by: string | null,
    payment_method: "CASH" | "CHECK",
    /** The day the expense was recorded, `YYYY-MM-DD`. */
    exp_date: string,
    company: string | null,
    invoice_number: string | null,
    credit_period_days: number | null,
    /** The day the expense was recorded plus the credit period. */
    due_date: string | null,
    /** The agreed day of a cash expense paid later. */
    cash_pay_date: string | null,
    /** The day that money was handed over; `null` while still owed. */
    cash_paid_date: string | null,
    checks: ExpenseCheck[],
}

export interface ExpensesDay {
    date: string,
    total: string,
    expenses: ExpenseRow[],
}

export interface ExpensesMonth {
    year: number,
    month: number,
    total: string,
    expenses: ExpenseRow[],
}

export interface ExpenseSettings {
    daily_check_limit: string,
}
