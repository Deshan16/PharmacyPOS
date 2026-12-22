-- Every payment on an order, so money that arrives on different days counts on the day it came.
-- What an order still owes = (total_amount - discount) - SUM(amount) of its payments.
CREATE TABLE Order_Payments (
    payment_id     BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id       BIGINT         NOT NULL,
    amount         DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(20)    NOT NULL,  -- 'cash', 'card' or 'qr'
    paid_date      DATE           NOT NULL,
    paid_time      TIME           NOT NULL,
    user_id        INT            NOT NULL,  -- who took the money
    FOREIGN KEY (order_id) REFERENCES Orders (order_id),
    FOREIGN KEY (user_id) REFERENCES Users (user_id),
    INDEX idx_order_payments_date (paid_date),
    INDEX idx_order_payments_order (order_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
