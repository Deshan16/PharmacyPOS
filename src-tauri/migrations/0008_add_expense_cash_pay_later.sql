-- Cash expenses that are paid on a later day (e.g. an agent drops off stock while no admin is
-- at the shop, and is given a day to collect the money).
--
--   cash_pay_date  : the day we agreed to pay. NULL: paid when it was recorded.
--   cash_paid_date : the day the money was actually handed over. NULL while still owed.
--
-- Existing expenses keep both empty, so they count as paid on the day they were recorded.

ALTER TABLE Expens
    ADD COLUMN cash_pay_date  DATE NULL AFTER due_date,
    ADD COLUMN cash_paid_date DATE NULL AFTER cash_pay_date,
    ADD INDEX idx_expens_cash_pay (payment_method, cash_pay_date),
    ADD INDEX idx_expens_cash_paid (payment_method, cash_paid_date);
