-- The other direction: a pending order whose payments already add up to total_amount - discount
-- is paid in full, so it is completed. Cancelled orders are left alone.
UPDATE Orders o
SET o.order_status = 'completed'
WHERE o.order_status = 'pending'
  AND COALESCE((SELECT SUM(p.amount) FROM Order_Payments p WHERE p.order_id = o.order_id), 0)
      = o.total_amount - o.discount;
