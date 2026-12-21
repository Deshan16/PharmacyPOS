-- The money handed over by the customer is no longer stored: receipts now print only the
-- subtotal, the discount and the total. This permanently deletes the old amount_paid values.
ALTER TABLE Orders DROP COLUMN amount_paid;
