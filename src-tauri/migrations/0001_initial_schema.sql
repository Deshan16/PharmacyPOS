-- Initial schema for a brand new database.
--
-- This is the first migration, so it builds everything the app needs in its final form.
-- Never edit it after it has run anywhere; every later change is a new numbered file
-- (0002_..., 0003_...), one change per file.
--
-- It inserts no data: the first admin user has to be created by hand (see README.md).

CREATE TABLE IF NOT EXISTS Users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL,
    full_name     VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('admin', 'pharmacist') NOT NULL DEFAULT 'pharmacist',
    UNIQUE KEY uq_users_username (username)
) DEFAULT CHARSET = utf8mb4;

-- One row per product. For a medicine, `name` is its GENERIC name (the brand name is in Medicines).
CREATE TABLE IF NOT EXISTS Product (
    prod_id             INT AUTO_INCREMENT PRIMARY KEY,
    prod_type           CHAR(3)        NOT NULL,          -- 'med' or 'gro'
    name                VARCHAR(100)   NOT NULL,          -- for medicines, name = generic_name
    reorder_level       DECIMAL(10, 4) NOT NULL,
    expiry_warning_days INT            NOT NULL
) DEFAULT CHARSET = utf8mb4;

-- Extra details for products whose prod_type is 'med'. Groceries have no row here.
CREATE TABLE IF NOT EXISTS Medicines (
    prod_id    INT PRIMARY KEY,
    brand_name VARCHAR(100) NOT NULL,
    form       VARCHAR(50)  NOT NULL,
    strength   VARCHAR(50)  NOT NULL,
    FOREIGN KEY (prod_id) REFERENCES Product (prod_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS Batches (
    batch_id          INT AUTO_INCREMENT PRIMARY KEY,
    prod_id           INT            NOT NULL,
    batch_number      VARCHAR(50)    NOT NULL,
    unit_bought_price DECIMAL(10, 2) NOT NULL,
    unit_sell_price   DECIMAL(10, 2) NOT NULL,
    expiry_date       DATE           NOT NULL,
    current_stock     DECIMAL(10, 4) NOT NULL,
    is_active         BOOLEAN        NOT NULL DEFAULT TRUE,   -- FALSE: sold out, expired or disabled
    FOREIGN KEY (prod_id) REFERENCES Product (prod_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS Orders (
    order_id        BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_date      DATE           NOT NULL,
    order_time      TIME           NOT NULL,
    total_amount    DECIMAL(10, 2) NOT NULL,
    payment_method  VARCHAR(20)    NOT NULL,
    order_status    VARCHAR(20)    NOT NULL,
    discount        DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    customer_name   VARCHAR(100)   NULL,                      -- optional, typed at checkout
    customer_mobile VARCHAR(20)    NULL,                      -- optional, typed at checkout
    user_id         INT            NOT NULL,                  -- the cashier who made the sale
    FOREIGN KEY (user_id) REFERENCES Users (user_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS Order_Details (
    order_detail_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id        BIGINT         NOT NULL,
    batch_id        INT            NOT NULL,
    bought_quantity DECIMAL(10, 4) NOT NULL,
    unit_sell_price DECIMAL(10, 2) NOT NULL,                  -- the price this line was SOLD at
    FOREIGN KEY (order_id) REFERENCES Orders (order_id),
    FOREIGN KEY (batch_id) REFERENCES Batches (batch_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS Expens (
    exp_id   INT AUTO_INCREMENT PRIMARY KEY,
    name     VARCHAR(400)   NOT NULL,
    price    DECIMAL(10, 2) NOT NULL,
    exp_time TIME           NOT NULL,
    exp_date DATE           NOT NULL,
    note     TEXT,
    user_id  INT            NOT NULL,                         -- who recorded the expense
    FOREIGN KEY (user_id) REFERENCES Users (user_id)
) DEFAULT CHARSET = utf8mb4;
