
-- ============================================================
-- PHARMACY POS - TEST DATA
-- Run AFTER creating at least one user.
-- ============================================================

START TRANSACTION;

SET @uid = (SELECT user_id FROM Users ORDER BY user_id LIMIT 1);

-- ============================================================
-- 1. MEDICINES
-- ============================================================

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('med', 'Paracetamol', 100, 90);
SET @p1 = LAST_INSERT_ID();

INSERT INTO Medicines VALUES (@p1, 'Panadol', 'Tablet', '500mg');

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('med', 'Amoxicillin', 50, 90);
SET @p2 = LAST_INSERT_ID();

INSERT INTO Medicines VALUES (@p2, 'Amoxil', 'Capsule', '500mg');

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('med', 'Cetirizine', 40, 60);
SET @p3 = LAST_INSERT_ID();

INSERT INTO Medicines VALUES (@p3, 'Zyrtec', 'Tablet', '10mg');

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('med', 'Omeprazole', 50, 90);
SET @p4 = LAST_INSERT_ID();

INSERT INTO Medicines VALUES (@p4, 'Losec', 'Capsule', '20mg');

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('med', 'Metformin', 100, 90);
SET @p5 = LAST_INSERT_ID();

INSERT INTO Medicines VALUES (@p5, 'Glucophage', 'Tablet', '500mg');

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('med', 'Vitamin C', 30, 60);
SET @p6 = LAST_INSERT_ID();

INSERT INTO Medicines VALUES (@p6, 'Redoxon', 'Tablet', '500mg');


-- ============================================================
-- 2. GROCERIES
-- ============================================================

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('gro', 'Bottled Water 1L', 30, 30);
SET @p7 = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('gro', 'Milk Powder 400g', 20, 60);
SET @p8 = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('gro', 'Biscuits 200g', 25, 30);
SET @p9 = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days)
VALUES ('gro', 'Toothpaste 100g', 15, 0);
SET @p10 = LAST_INSERT_ID();


-- ============================================================
-- 3. BATCHES
-- Each product has multiple batches in some cases.
-- Includes different prices, stock levels and expiry dates.
-- ============================================================

-- Paracetamol

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p1, 'PCM-2026-001', 2.50, 4.00, '2027-08-31', 500);
SET @b1 = LAST_INSERT_ID();

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p1, 'PCM-2026-002', 2.80, 4.50, '2027-03-31', 75);
SET @b2 = LAST_INSERT_ID();


-- Amoxicillin

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p2, 'AMX-2026-001', 12.00, 18.00, '2027-06-30', 200);
SET @b3 = LAST_INSERT_ID();

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p2, 'AMX-2026-002', 13.00, 19.50, '2027-02-28', 30);
SET @b4 = LAST_INSERT_ID();


-- Cetirizine

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p3, 'CTZ-2026-001', 5.00, 8.00, '2027-09-30', 120);
SET @b5 = LAST_INSERT_ID();


-- Omeprazole

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p4, 'OMP-2026-001', 8.00, 13.00, '2027-07-31', 180);
SET @b6 = LAST_INSERT_ID();


-- Metformin

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p5, 'MET-2026-001', 4.00, 6.50, '2027-12-31', 300);
SET @b7 = LAST_INSERT_ID();


-- Vitamin C

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p6, 'VTC-2026-001', 10.00, 15.00, '2027-05-31', 8);
SET @b8 = LAST_INSERT_ID();


-- Bottled Water

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p7, 'WTR-2026-001', 80.00, 120.00, '2027-06-30', 100);
SET @b9 = LAST_INSERT_ID();


-- Milk Powder

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p8, 'MLK-2026-001', 850.00, 1050.00, '2027-03-31', 45);
SET @b10 = LAST_INSERT_ID();


-- Biscuits

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p9, 'BSC-2026-001', 120.00, 160.00, '2027-01-15', 60);
SET @b11 = LAST_INSERT_ID();


-- Toothpaste

INSERT INTO Batches
(prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock)
VALUES
(@p10, 'TP-2026-001', 180.00, 250.00, '2028-12-31', 35);
SET @b12 = LAST_INSERT_ID();


-- ============================================================
-- 4. ORDERS
-- Historical sales for testing analytics.
-- ============================================================

-- Order 1: Cash payment

INSERT INTO Orders
(order_date, order_time, total_amount, payment_method,
 order_status, discount, customer_name, customer_mobile, user_id)
VALUES
(CURDATE() - INTERVAL 6 DAY, '09:15:00', 68.00, 'cash',
 'completed', 0.00, 'Nimal Perera', '0771234567', @uid);
SET @o1 = LAST_INSERT_ID();

INSERT INTO Order_Details
(order_id, batch_id, bought_quantity, unit_sell_price)
VALUES
(@o1, @b1, 10, 4.00),
(@o1, @b5, 3, 8.00);


-- Order 2: Card payment

INSERT INTO Orders
(order_date, order_time, total_amount, payment_method,
 order_status, discount, customer_name, customer_mobile, user_id)
VALUES
(CURDATE() - INTERVAL 5 DAY, '10:30:00', 94.00, 'card',
 'completed', 5.00, 'Kamal Silva', '0712345678', @uid);
SET @o2 = LAST_INSERT_ID();

INSERT INTO Order_Details
(order_id, batch_id, bought_quantity, unit_sell_price)
VALUES
(@o2, @b3, 3, 18.00),
(@o2, @b6, 3, 13.00);


-- Order 3: QR payment

INSERT INTO Orders
(order_date, order_time, total_amount, payment_method,
 order_status, discount, customer_name, customer_mobile, user_id)
VALUES
(CURDATE() - INTERVAL 4 DAY, '11:45:00', 1200.00, 'qr',
 'completed', 0.00, 'Amaya Fernando', '0751234567', @uid);
SET @o3 = LAST_INSERT_ID();

INSERT INTO Order_Details
(order_id, batch_id, bought_quantity, unit_sell_price)
VALUES
(@o3, @b10, 1, 1050.00),
(@o3, @b9, 1, 120.00),
(@o3, @b11, 1, 160.00);


-- Order 4: Cash payment

INSERT INTO Orders
(order_date, order_time, total_amount, payment_method,
 order_status, discount, customer_name, customer_mobile, user_id)
VALUES
(CURDATE() - INTERVAL 3 DAY, '14:20:00', 130.00, 'cash',
 'completed', 0.00, 'Saman Kumara', '0761234567', @uid);
SET @o4 = LAST_INSERT_ID();

INSERT INTO Order_Details
(order_id, batch_id, bought_quantity, unit_sell_price)
VALUES
(@o4, @b7, 10, 6.50),
(@o4, @b8, 4, 15.00);


-- Order 5: Card payment

INSERT INTO Orders
(order_date, order_time, total_amount, payment_method,
 order_status, discount, customer_name, customer_mobile, user_id)
VALUES
(CURDATE() - INTERVAL 2 DAY, '16:10:00', 250.00, 'card',
 'completed', 0.00, 'Tharushi Jay', '0721234567', @uid);
SET @o5 = LAST_INSERT_ID();

INSERT INTO Order_Details
(order_id, batch_id, bought_quantity, unit_sell_price)
VALUES
(@o5, @b12, 1, 250.00);


-- Order 6: QR payment

INSERT INTO Orders
(order_date, order_time, total_amount, payment_method,
 order_status, discount, customer_name, customer_mobile, user_id)
VALUES
(CURDATE() - INTERVAL 1 DAY, '18:30:00', 186.00, 'qr',
 'completed', 0.00, 'Kasun Bandara', '0781234567', @uid);
SET @o6 = LAST_INSERT_ID();

INSERT INTO Order_Details
(order_id, batch_id, bought_quantity, unit_sell_price)
VALUES
(@o6, @b1, 15, 4.00),
(@o6, @b5, 3, 8.00),
(@o6, @b11, 1, 160.00);


-- Order 7: Today's sale

INSERT INTO Orders
(order_date, order_time, total_amount, payment_method,
 order_status, discount, customer_name, customer_mobile, user_id)
VALUES
(CURDATE(), '09:45:00', 215.00, 'cash',
 'completed', 0.00, 'Dilini Perera', '0701234567', @uid);
SET @o7 = LAST_INSERT_ID();

INSERT INTO Order_Details
(order_id, batch_id, bought_quantity, unit_sell_price)
VALUES
(@o7, @b2, 10, 4.50),
(@o7, @b9, 1, 120.00),
(@o7, @b5, 6, 8.00);


-- ============================================================
-- 5. UPDATE STOCK AFTER SALES
-- Important: Order_Details does not automatically reduce stock.
-- ============================================================

UPDATE Batches SET current_stock = current_stock - 10 WHERE batch_id = @b1;
UPDATE Batches SET current_stock = current_stock - 10 WHERE batch_id = @b2;
UPDATE Batches SET current_stock = current_stock - 3 WHERE batch_id = @b3;
UPDATE Batches SET current_stock = current_stock - 3 WHERE batch_id = @b6;
UPDATE Batches SET current_stock = current_stock - 1 WHERE batch_id = @b9;
UPDATE Batches SET current_stock = current_stock - 1 WHERE batch_id = @b10;
UPDATE Batches SET current_stock = current_stock - 1 WHERE batch_id = @b11;
UPDATE Batches SET current_stock = current_stock - 10 WHERE batch_id = @b7;
UPDATE Batches SET current_stock = current_stock - 4 WHERE batch_id = @b8;
UPDATE Batches SET current_stock = current_stock - 1 WHERE batch_id = @b12;
UPDATE Batches SET current_stock = current_stock - 15 WHERE batch_id = @b1;
UPDATE Batches SET current_stock = current_stock - 3 WHERE batch_id = @b5;
UPDATE Batches SET current_stock = current_stock - 6 WHERE batch_id = @b5;
UPDATE Batches SET current_stock = current_stock - 1 WHERE batch_id = @b11;
UPDATE Batches SET current_stock = current_stock - 1 WHERE batch_id = @b9;

COMMIT;

-- ============================================================
-- END OF TEST DATA
-- ============================================================
