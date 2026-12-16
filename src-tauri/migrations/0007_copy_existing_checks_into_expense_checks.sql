-- Expenses paid by check before this change hold their single check inside the Expens row.
-- Copy each one into Expense_Checks as an already-written check, so the daily check limit and
-- the expanded expense view treat old and new check expenses the same way.
-- The old Expens.check_* columns are left untouched.

INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, check_due_date)
SELECT exp_id, price, check_issued_date, 'ISSUED', check_number, check_issued_date, check_due_date
FROM Expens
WHERE payment_method = 'CHECK' AND check_issued_date IS NOT NULL;
