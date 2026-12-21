-- Old completed sales were paid when they were made.
UPDATE Orders SET paid_date = order_date, paid_time = order_time WHERE order_status = 'completed';
