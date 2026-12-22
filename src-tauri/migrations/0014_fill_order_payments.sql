-- Old completed sales were paid in full when they were made.
INSERT INTO Order_Payments (order_id, amount, payment_method, paid_date, paid_time, user_id)
SELECT order_id, total_amount - COALESCE(discount, 0), payment_method, order_date, order_time, user_id
FROM Orders
WHERE order_status = 'completed' AND total_amount - COALESCE(discount, 0) > 0;
