-- Money in and out of the till in one list: payments are positive, refunds are negative.
-- Sales and profit read this instead of Order_Payments, so a refund lowers the day it was given.
CREATE OR REPLACE VIEW Order_Money AS
SELECT order_id, amount, payment_method, paid_date, paid_time
FROM Order_Payments
UNION ALL
SELECT order_id, -amount, payment_method, refund_date, refund_time
FROM Order_Refunds;
