-- Baseline: the tables the app needs, as they were BEFORE migrations were introduced.
--
-- Every statement is CREATE TABLE IF NOT EXISTS, so on a database that already has these tables
-- (the shop's existing one) this file changes nothing. On a brand new database it builds them.
-- Never edit this file once it has run anywhere; add a new numbered migration instead.
--
-- No data is inserted here. A new install still needs its first admin user created by hand.

CREATE TABLE IF NOT EXISTS Product (
    prod_id             INT AUTO_INCREMENT PRIMARY KEY,
    prod_type           CHAR(3)       NOT NULL,          -- 'med' or 'gro'
    name                VARCHAR(100)  NOT NULL,
    reorder_level       DECIMAL(10, 4) NOT NULL,
    expiry_warning_days INT           NOT NULL
);

CREATE TABLE IF NOT EXISTS Medicines (
    prod_id      INT PRIMARY KEY,
    generic_name VARCHAR(100) NOT NULL,
    company      VARCHAR(100) NOT NULL,
    form         VARCHAR(50)  NOT NULL,
    strength     VARCHAR(50)  NOT NULL,
    FOREIGN KEY (prod_id) REFERENCES Product (prod_id)
);

CREATE TABLE IF NOT EXISTS Batches (
    batch_id          INT AUTO_INCREMENT PRIMARY KEY,
    prod_id           INT            NOT NULL,
    batch_number      VARCHAR(50)    NOT NULL,
    unit_bought_price DECIMAL(10, 2) NOT NULL,
    unit_sell_price   DECIMAL(10, 2) NOT NULL,
    expiry_date       DATE           NOT NULL,
    current_stock     DECIMAL(10, 4) NOT NULL,
    is_active         BOOLEAN        NOT NULL DEFAULT TRUE,
    FOREIGN KEY (prod_id) REFERENCES Product (prod_id)
);

CREATE TABLE IF NOT EXISTS Orders (
    order_id       INT AUTO_INCREMENT PRIMARY KEY,
    order_date     DATE           NOT NULL,
    order_time     TIME           NOT NULL,
    total_amount   DECIMAL(10, 2) NOT NULL,
    payment_method VARCHAR(20)    NOT NULL,
    order_status   VARCHAR(20)    NOT NULL,
    discount       DECIMAL(10, 2) NULL                   -- nullable on purpose: old orders have no discount
);

CREATE TABLE IF NOT EXISTS Order_Details (
    order_detail_id INT AUTO_INCREMENT PRIMARY KEY,
    order_id        INT            NOT NULL,
    batch_id        INT            NOT NULL,
    bought_quantity DECIMAL(10, 4) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES Orders (order_id),
    FOREIGN KEY (batch_id) REFERENCES Batches (batch_id)
);

CREATE TABLE IF NOT EXISTS Users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('admin', 'pharmacist') NOT NULL DEFAULT 'pharmacist'
);

CREATE TABLE IF NOT EXISTS Expens (
    exp_id   INT AUTO_INCREMENT PRIMARY KEY,
    name     VARCHAR(400)   NOT NULL,
    price    DECIMAL(10, 2) NOT NULL,
    exp_time TIME           NOT NULL,
    exp_date DATE           NOT NULL,
    note     TEXT
);
