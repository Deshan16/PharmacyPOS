-- Money handed over by the customer, so a receipt can be reprinted with the right
-- "Total paid" and "Change". NULL for sales made before this change.
ALTER TABLE Orders ADD COLUMN amount_paid DECIMAL(10, 2) NULL AFTER discount;
