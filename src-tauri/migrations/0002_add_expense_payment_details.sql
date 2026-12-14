-- Add payment type and optional check dates to existing expenses.
-- Existing records are treated as cash expenses.

ALTER TABLE Expens
    ADD COLUMN payment_method ENUM('CASH', 'CHECK') NOT NULL DEFAULT 'CASH' AFTER user_id,
    ADD COLUMN check_issued_date DATE NULL AFTER payment_method,
    ADD COLUMN check_due_date DATE NULL AFTER check_issued_date;

CREATE INDEX idx_expens_check_issued_date ON Expens (payment_method, check_issued_date);
