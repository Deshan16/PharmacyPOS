-- An order is completed only when its payments add up to total_amount - discount. One marked
-- completed whose payments fall short still owes money, so it goes back to pending.
-- Cancelled orders are left alone.
UPDATE Orders o
SET o.order_status = 'pending'
WHERE o.order_status = 'completed'
  AND COALESCE((SELECT SUM(p.amount) FROM Order_Payments p WHERE p.order_id = o.order_id), 0)
      < o.total_amount - o.discount;
