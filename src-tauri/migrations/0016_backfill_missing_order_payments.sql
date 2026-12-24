-- A completed order must have been paid in full. Same rule as 0014, for any completed order that
-- still has no payment row at all (nothing to add up): it was paid in full when it was made.
INSERT INTO Order_Payments (order_id, amount, payment_method, paid_date, paid_time, user_id)
SELECT o.order_id, o.total_amount - COALESCE(o.discount, 0), o.payment_method, o.order_date, o.order_time, o.user_id
FROM Orders o
WHERE o.order_status = 'completed'
  AND o.total_amount - COALESCE(o.discount, 0) > 0
  AND NOT EXISTS (SELECT 1 FROM Order_Payments p WHERE p.order_id = o.order_id);
