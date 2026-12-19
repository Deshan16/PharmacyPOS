-- ============================================================================
-- PharmacyPOS: complete database schema (final form of migrations 0001 - 0010).
--
--     CREATE DATABASE pharmacy CHARACTER SET utf8mb4;
--     mysql -u <user> -p pharmacy < schema.sql
--
-- Creates empty tables only (plus the one AppSettings row the app needs).
-- Then create an admin user (see bottom), and load seed_profit_test_data.sql if you want test data.
-- ============================================================================

CREATE TABLE Users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL,
    full_name     VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('admin', 'pharmacist') NOT NULL DEFAULT 'pharmacist',
    UNIQUE KEY uq_users_username (username)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE Product (
    prod_id             INT AUTO_INCREMENT PRIMARY KEY,
    prod_type           CHAR(3)        NOT NULL,          -- 'med' or 'gro'
    name                VARCHAR(100)   NOT NULL,          -- for medicines, name = generic_name
    reorder_level       DECIMAL(10, 4) NOT NULL,
    expiry_warning_days INT            NOT NULL
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE Medicines (
    prod_id    INT PRIMARY KEY,
    brand_name VARCHAR(100) NOT NULL,
    form       VARCHAR(50)  NOT NULL,
    strength   VARCHAR(50)  NOT NULL,
    FOREIGN KEY (prod_id) REFERENCES Product (prod_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE Batches (
    batch_id          INT AUTO_INCREMENT PRIMARY KEY,
    prod_id           INT            NOT NULL,
    batch_number      VARCHAR(50)    NOT NULL,
    unit_bought_price DECIMAL(10, 2) NOT NULL,
    unit_sell_price   DECIMAL(10, 2) NOT NULL,
    expiry_date       DATE           NOT NULL,
    current_stock     DECIMAL(10, 4) NOT NULL,
    is_active         BOOLEAN        NOT NULL DEFAULT TRUE,
    FOREIGN KEY (prod_id) REFERENCES Product (prod_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE Orders (
    order_id        BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_date      DATE           NOT NULL,
    order_time      TIME           NOT NULL,
    total_amount    DECIMAL(10, 2) NOT NULL,
    payment_method  VARCHAR(20)    NOT NULL,
    order_status    VARCHAR(20)    NOT NULL,
    discount        DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    amount_paid     DECIMAL(10, 2) NULL,
    customer_name   VARCHAR(100)   NULL,
    customer_mobile VARCHAR(20)    NULL,
    user_id         INT            NOT NULL,
    FOREIGN KEY (user_id) REFERENCES Users (user_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE Order_Details (
    order_detail_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id        BIGINT         NOT NULL,
    batch_id        INT            NOT NULL,
    bought_quantity DECIMAL(10, 4) NOT NULL,
    unit_sell_price DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES Orders (order_id),
    FOREIGN KEY (batch_id) REFERENCES Batches (batch_id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE Expens (
    exp_id             INT AUTO_INCREMENT PRIMARY KEY,
    name               VARCHAR(400)   NOT NULL,
    company            VARCHAR(150)   NULL,
    invoice_number     VARCHAR(50)    NULL,
    credit_period_days INT            NULL,
    due_date           DATE           NULL,
    cash_pay_date      DATE           NULL,
    cash_paid_date     DATE           NULL,
    price              DECIMAL(10, 2) NOT NULL,
    exp_time           TIME           NOT NULL,
    exp_date           DATE           NOT NULL,
    note               TEXT,
    user_id            INT            NOT NULL,
    payment_method     ENUM('CASH', 'CHECK') NOT NULL DEFAULT 'CASH',
    check_number       VARCHAR(30)    NULL,
    check_issued_date  DATE           NULL,
    check_due_date     DATE           NULL,
    FOREIGN KEY (user_id) REFERENCES Users (user_id),
    INDEX idx_expens_check_issued_date (payment_method, check_issued_date),
    INDEX idx_expens_cash_pay (payment_method, cash_pay_date),
    INDEX idx_expens_cash_paid (payment_method, cash_paid_date)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE Expense_Checks (
    check_id         INT AUTO_INCREMENT PRIMARY KEY,
    exp_id           INT            NOT NULL,
    amount           DECIMAL(10, 2) NOT NULL,
    planned_date     DATE           NOT NULL,
    status           ENUM('ALLOCATED', 'ISSUED') NOT NULL DEFAULT 'ALLOCATED',
    check_number     VARCHAR(30)    NULL,
    issued_date      DATE           NULL,
    handed_over_date DATE           NULL,
    check_due_date   DATE           NULL,
    FOREIGN KEY (exp_id) REFERENCES Expens (exp_id) ON DELETE CASCADE,
    INDEX idx_expense_checks_planned (status, planned_date),
    INDEX idx_expense_checks_issued  (status, issued_date)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE AppSettings (
    setting_key   VARCHAR(100)   NOT NULL PRIMARY KEY,
    setting_value DECIMAL(10, 2) NOT NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO AppSettings (setting_key, setting_value) VALUES ('daily_check_limit', 160000.00);

-- ----------------------------------------------------------------------------
-- First admin user. The password must be an Argon2 hash, the same kind the app stores.
-- Replace the placeholder, then uncomment:
--
-- INSERT INTO Users (username, full_name, password_hash, role)
-- VALUES ('admin', 'Shop Admin', '<argon2 hash here>', 'admin');
-- ----------------------------------------------------------------------------