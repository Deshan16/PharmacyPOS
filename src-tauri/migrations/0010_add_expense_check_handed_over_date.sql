-- The day a written check was issued (handed to the company). NULL: not issued yet.
-- Not to be confused with `issued_date`, which is the day the check was WRITTEN.

ALTER TABLE Expense_Checks
    ADD COLUMN handed_over_date DATE NULL AFTER issued_date;
