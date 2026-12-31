-- The money the customer handed over, all payments together, so a reprinted receipt can show the
-- change again. It minus the order's payments is the change given.
-- NULL for orders made before this: their values were never saved, so they are not guessed.
ALTER TABLE Orders ADD COLUMN amount_paid DECIMAL(10, 2) NULL AFTER discount;
