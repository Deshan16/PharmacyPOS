/** Figures worked out from expense rows. No DOM access. */

import Decimal from "decimal.js";
import type { ExpenseRow } from "./types";

export interface Label {
    text: string,
    /** Picks the colour: `.pill_<level>` in style.css. */
    level: "todo" | "written" | "pending" | "done",
}

/** The two labels next to a check expense's name: how far writing has got, and how far issuing has. */
export function checkProgress(expense: ExpenseRow): [writing: Label, issuing: Label] | null {
    const total = expense.checks.length;
    if (expense.payment_method !== "CHECK" || total === 0) return null;
    const written = expense.checks.filter((c) => c.status === "ISSUED").length;
    const issued = expense.checks.filter((c) => c.handed_over_date !== null).length;
    const covered = unallocated(expense).lte(0);   // no part of the amount is still without a check

    let writing: Label;
    if (written === 0) writing = { text: total > 1 ? `${total} cheques to write` : "To write", level: "todo" };
    else if (written < total) writing = { text: `${written} of ${total} written`, level: "todo" };
    else if (!covered) writing = { text: `${written} written`, level: "written" };
    else writing = { text: total > 1 ? "All written" : "Written", level: "written" };

    let issuing: Label;
    if (issued === 0) issuing = { text: "Not issued", level: "pending" };
    else if (issued < total) issuing = { text: `${issued} of ${total} issued`, level: "pending" };
    else if (!covered) issuing = { text: `${issued} issued`, level: "pending" };
    else issuing = { text: total > 1 ? "All issued" : "Issued", level: "done" };

    return [writing, issuing];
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