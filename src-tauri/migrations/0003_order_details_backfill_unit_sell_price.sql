-- Step 2 of 3: fill the price for orders saved before this change.
-- Best available guess is the batch's CURRENT price. If the price of a batch was changed
-- in the past, those old lines get the newer price (the old price was never stored).
UPDATE Order_Details od
JOIN Batches b ON b.batch_id = od.batch_id
SET od.unit_sell_price = b.unit_sell_price
WHERE od.unit_sell_price IS NULL;
