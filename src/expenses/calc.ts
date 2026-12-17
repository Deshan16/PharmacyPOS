/** Figures worked out from expense rows. No DOM access. */

import Decimal from "decimal.js";
import type { ExpenseRow } from "./types";

/** What to show next to a check expense's name: how many of its checks are written. */
export function checkProgress(expense: ExpenseRow): { text: string, level: "todo" | "partial" | "done" } | null {
    if (expense.payment_method !== "CHECK") return null;
    const total = expense.checks.length;
    const written = expense.checks.filter((c) => c.status === "ISSUED").length;
    if (total === 0) return null;
    if (written === total && unallocated(expense).gt(0)) return { text: `${written} written`, level: "partial" };
    if (written === 0) return { text: total > 1 ? `${total} checks to write` : "Check to write", level: "todo" };
    if (written < total) return { text: `${written} of ${total} checks written`, level: "partial" };
    const issued = expense.checks.filter((c) => c.handed_over_date !== null).length;
    if (issued === total) return { text: total > 1 ? "All checks issued" : "Check issued", level: "done" };
    if (issued > 0) return { text: `${issued} of ${total} checks issued`, level: "partial" };
    return { text: total > 1 ? "All checks written" : "Check written", level: "partial" };
}

/** How much of a check expense has no check yet. */
export function unallocated(expense: ExpenseRow): Decimal {
    if (expense.payment_method !== "CHECK") return new Decimal(0);
    return expense.checks.reduce((left, c) => left.minus(new Decimal(c.amount)), new Decimal(expense.price));
}

export function owedSum(expenses: ExpenseRow[]): Decimal {
    return expenses.filter((e) => e.cash_pay_date && !e.cash_paid_date)
        .reduce((sum, e) => sum.plus(new Decimal(e.price)), new Decimal(0));
}
