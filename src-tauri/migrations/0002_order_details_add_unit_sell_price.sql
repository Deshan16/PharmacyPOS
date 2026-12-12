-- Step 1 of 3: remember the price a line was actually sold at.
-- Added as NULL first so the rows that already exist can be filled in (next file).
ALTER TABLE Order_Details
    ADD COLUMN unit_sell_price DECIMAL(10, 2) NULL AFTER bought_quantity;
