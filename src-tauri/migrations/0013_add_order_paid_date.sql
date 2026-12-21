-- When the money was received. NULL while an order is pending.
ALTER TABLE Orders
    ADD COLUMN paid_date DATE NULL AFTER order_time,
    ADD COLUMN paid_time TIME NULL AFTER paid_date,
    ADD INDEX idx_orders_status_paid (order_status, paid_date);
