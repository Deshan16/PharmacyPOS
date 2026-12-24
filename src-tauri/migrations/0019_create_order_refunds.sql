-- A refund gives back the money an order had received (completed or pending), restores its stock and
-- marks the order 'refunded'. One row per payment method used, so cash, card and QR totals stay right.
-- The money counts on the day it was handed back, not on the day of the sale.
CREATE TABLE IF NOT EXISTS Order_Refunds (
    refund_id      BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id       BIGINT         NOT NULL,
    amount         DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(20)    NOT NULL,  -- 'cash', 'card' or 'qr': how the money was first received
    refund_date    DATE           NOT NULL,
    refund_time    TIME           NOT NULL,
    reason         VARCHAR(255)   NULL,
    user_id        INT            NOT NULL,  -- who gave the refund
    FOREIGN KEY (order_id) REFERENCES Orders (order_id),
    FOREIGN KEY (user_id) REFERENCES Users (user_id),
    INDEX idx_order_refunds_date (refund_date),
    INDEX idx_order_refunds_order (order_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
