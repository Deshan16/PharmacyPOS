-- Step 3 of 3: from now on every sold line must carry its price.
ALTER TABLE Order_Details
    MODIFY COLUMN unit_sell_price DECIMAL(10, 2) NOT NULL;
