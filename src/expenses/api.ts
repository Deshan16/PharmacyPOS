/** One function per Tauri command in expenses.rs. */

import { invoke } from "@tauri-apps/api/core";
import type { DueCheck, ExpenseRow, ExpensesDay, ExpensesMonth, ExpenseSettings, NewExpense } from "./types";

export function addExpense(expense: NewExpense): Promise<void> {
    return invoke("add_expense", { expense: expense });
}

export function listExpenses(date: string): Promise<ExpensesDay> {
    return invoke<ExpensesDay>("list_expenses", { date: date });
}

export function listExpensesMonth(date: string): Promise<ExpensesMonth> {
    return invoke<ExpensesMonth>("list_expenses_month", { date: date });
}

export function searchExpenses(text: string, date: string | null): Promise<ExpenseRow[]> {
    return invoke<ExpenseRow[]>("search_expenses", { text: text, date: date });
}

export function listChecksDue(date: string): Promise<DueCheck[]> {
    return invoke<DueCheck[]>("list_checks_due", { date: date });
}

export function deleteExpense(expId: number): Promise<void> {
    return invoke("delete_expense", { expId: expId });
}

export function issueExpenseCheck(checkId: number, checkNumber: string, issuedDate: string, checkDueDate: string | null): Promise<void> {
    return invoke("issue_expense_check", { checkId: checkId, checkNumber: checkNumber, issuedDate: issuedDate, checkDueDate: checkDueDate });
}

export function handOverExpenseCheck(checkId: number, handedOverDate: string): Promise<void> {
    return invoke("hand_over_expense_check", { checkId: checkId, handedOverDate: handedOverDate });
}

export function listUnpaidCash(): Promise<ExpenseRow[]> {
    return invoke<ExpenseRow[]>("list_unpaid_cash");
}

export function payCashExpense(expId: number, paidDate: string): Promise<void> {
    return invoke("pay_cash_expense", { expId: expId, paidDate: paidDate });
}

export function rescheduleCashExpense(expId: number, payDate: string): Promise<void> {
    return invoke("reschedule_cash_expense", { expId: expId, payDate: payDate });
}

export function listUnallocatedChecks(): Promise<ExpenseRow[]> {
    return invoke<ExpenseRow[]>("list_unallocated_checks");
}

export function addExpenseCheck(expId: number, amount: string): Promise<void> {
    return invoke("add_expense_check", { expId: expId, amount: amount });
}

export function editExpenseAmount(expId: number, amount: string): Promise<void> {
    return invoke("edit_expense_amount", { expId: expId, amount: amount });
}

export function getExpenseSettings(): Promise<ExpenseSettings> {
    return invoke<ExpenseSettings>("get_expense_settings");
}

export function updateDailyCheckLimit(limit: string): Promise<void> {
    return invoke("update_daily_check_limit", { limit: limit });
}
