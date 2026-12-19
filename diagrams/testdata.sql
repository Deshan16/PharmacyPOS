-- ============================================================================
-- TEST DATA for the Sales / Profit pages.   (NOT a real migration: run by hand)
--
-- Every date is relative to CURDATE(), so the data always looks "recent".
-- Run reset_orders_and_expenses.sql first for a clean slate, then this file:
--     mysql -u <user> -p <database> < seed_profit_test_data.sql
--
-- Needs at least one user in Users (the first user is used as cashier / recorder).
-- It adds its own 6 test products with batch numbers starting "TST-".
-- See EXPECTED_RESULTS.md for what the Profit page should show.
--
-- Rule being tested:  net profit of a day =
--     completed sales (cash + card + QR, minus discount)
--   - cash expenses paid that day (pay-later cash counts on the day it was paid)
--   - written cheques whose DUE DATE is that day
-- ============================================================================

START TRANSACTION;
SET @uid = (SELECT user_id FROM Users ORDER BY user_id LIMIT 1);

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days) VALUES ('med', 'Paracetamol', 50, 60);
SET @p_PARA = LAST_INSERT_ID();
INSERT INTO Medicines (prod_id, brand_name, form, strength) VALUES (@p_PARA, 'Panadol', 'Tablet', '500mg');
INSERT INTO Batches (prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock) VALUES (@p_PARA, 'TST-PCM-001', 3, 5, '2028-06-30', 3945);
SET @b_PARA = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days) VALUES ('med', 'Amoxicillin', 50, 60);
SET @p_AMOX = LAST_INSERT_ID();
INSERT INTO Medicines (prod_id, brand_name, form, strength) VALUES (@p_AMOX, 'Amoxil', 'Capsule', '500mg');
INSERT INTO Batches (prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock) VALUES (@p_AMOX, 'TST-AMX-001', 14, 20, '2028-03-31', 2705);
SET @b_AMOX = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days) VALUES ('med', 'Cetirizine', 50, 60);
SET @p_CETI = LAST_INSERT_ID();
INSERT INTO Medicines (prod_id, brand_name, form, strength) VALUES (@p_CETI, 'Zyrtec', 'Tablet', '10mg');
INSERT INTO Batches (prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock) VALUES (@p_CETI, 'TST-CTZ-001', 6, 10, '2028-09-30', 2571);
SET @b_CETI = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days) VALUES ('gro', 'Milk Powder 400g', 50, 60);
SET @p_MILK = LAST_INSERT_ID();
INSERT INTO Batches (prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock) VALUES (@p_MILK, 'TST-MLK-001', 850, 1000, '2028-01-31', 415);
SET @b_MILK = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days) VALUES ('gro', 'Bottled Water 1L', 50, 60);
SET @p_WATR = LAST_INSERT_ID();
INSERT INTO Batches (prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock) VALUES (@p_WATR, 'TST-WTR-001', 70, 100, '2027-12-31', 961);
SET @b_WATR = LAST_INSERT_ID();

INSERT INTO Product (prod_type, name, reorder_level, expiry_warning_days) VALUES ('gro', 'Toothpaste 100g', 50, 60);
SET @p_PAST = LAST_INSERT_ID();
INSERT INTO Batches (prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock) VALUES (@p_PAST, 'TST-TP-001', 180, 250, '2029-12-31', 22);
SET @b_PAST = LAST_INSERT_ID();

-- ---------------------------------------------------------------- orders
INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 305 DAY, '11:00:00', 6250.00, 'card', 'completed', 0.00, 6250.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 25, 250.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 305 DAY, '13:00:00', 7000.00, 'cash', 'completed', 0.00, 7000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 7, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 305 DAY, '18:45:00', 125.00, 'card', 'completed', 0.00, 125.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 25, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 275 DAY, '09:45:00', 145.00, 'cash', 'completed', 0.00, 200.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 29, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 275 DAY, '13:00:00', 8000.00, 'cash', 'completed', 0.00, 8000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 8, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 275 DAY, '13:15:00', 4000.00, 'card', 'completed', 0.00, 4000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 4, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 275 DAY, '13:45:00', 8300.00, 'cash', 'completed', 0.00, 8300.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 83, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 275 DAY, '20:00:00', 250.00, 'card', 'completed', 0.00, 250.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 50, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 275 DAY, '20:00:00', 19500.00, 'cash', 'completed', 0.00, 19500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 78, 250.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 245 DAY, '09:30:00', 14500.00, 'card', 'completed', 0.00, 14500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 58, 250.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 245 DAY, '09:30:00', 305.00, 'cash', 'completed', 0.00, 400.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 61, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 245 DAY, '12:15:00', 440.00, 'qr', 'completed', 0.00, 440.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 44, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 245 DAY, '12:30:00', 330.00, 'card', 'completed', 0.00, 330.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 66, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 245 DAY, '13:00:00', 7000.00, 'cash', 'completed', 0.00, 7000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 7, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 245 DAY, '19:15:00', 11000.00, 'cash', 'completed', 0.00, 11000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 11, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 215 DAY, '09:00:00', 130.00, 'cash', 'completed', 0.00, 200.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 26, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 215 DAY, '13:00:00', 8000.00, 'cash', 'completed', 0.00, 8000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 8, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 215 DAY, '17:30:00', 670.00, 'cash', 'completed', 0.00, 700.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 67, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 215 DAY, '18:00:00', 7000.00, 'qr', 'completed', 0.00, 7000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 28, 250.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 215 DAY, '19:15:00', 420.00, 'cash', 'completed', 0.00, 500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 84, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 185 DAY, '13:00:00', 4000.00, 'cash', 'completed', 0.00, 4000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 4, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 185 DAY, '14:15:00', 12750.00, 'cash', 'completed', 0.00, 12800.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 51, 250.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 185 DAY, '14:30:00', 1500.00, 'cash', 'completed', 0.00, 1500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 15, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 155 DAY, '12:00:00', 11000.00, 'qr', 'completed', 0.00, 11000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 11, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 155 DAY, '13:00:00', 10000.00, 'cash', 'completed', 0.00, 10000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 10, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 155 DAY, '13:15:00', 3000.00, 'cash', 'completed', 0.00, 3000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 3, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 155 DAY, '13:45:00', 7000.00, 'cash', 'completed', 0.00, 7000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 7, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 155 DAY, '20:15:00', 15750.00, 'cash', 'completed', 0.00, 15800.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 63, 250.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 125 DAY, '09:15:00', 420.00, 'qr', 'completed', 0.00, 420.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_AMOX, 21, 20.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 125 DAY, '10:00:00', 330.00, 'cash', 'completed', 0.00, 400.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 33, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 125 DAY, '11:30:00', 7500.00, 'cash', 'completed', 0.00, 7500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 75, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 125 DAY, '13:00:00', 5000.00, 'cash', 'completed', 0.00, 5000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 5, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 125 DAY, '15:45:00', 270.00, 'cash', 'completed', 0.00, 300.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 54, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 125 DAY, '19:15:00', 460.00, 'qr', 'completed', 0.00, 460.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_AMOX, 23, 20.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 125 DAY, '19:15:00', 5400.00, 'cash', 'completed', 0.00, 5400.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 54, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 95 DAY, '11:30:00', 15000.00, 'cash', 'completed', 0.00, 15000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 60, 250.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 95 DAY, '12:45:00', 180.00, 'qr', 'completed', 0.00, 180.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 18, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 95 DAY, '13:00:00', 5000.00, 'cash', 'completed', 0.00, 5000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 5, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 95 DAY, '15:15:00', 220.00, 'cash', 'completed', 0.00, 300.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_AMOX, 11, 20.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 95 DAY, '18:00:00', 295.00, 'card', 'completed', 0.00, 295.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 59, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 65 DAY, '09:45:00', 80.00, 'qr', 'completed', 0.00, 80.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 16, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 65 DAY, '11:45:00', 360.00, 'qr', 'completed', 0.00, 360.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 36, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 65 DAY, '13:00:00', 4000.00, 'cash', 'completed', 0.00, 4000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 4, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 65 DAY, '20:00:00', 5000.00, 'cash', 'completed', 0.00, 5000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 50, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 35 DAY, '13:00:00', 4000.00, 'cash', 'completed', 0.00, 4000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 4, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 35 DAY, '14:15:00', 1200.00, 'qr', 'completed', 0.00, 1200.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_AMOX, 60, 20.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 35 DAY, '18:45:00', 2000.00, 'cash', 'completed', 0.00, 2000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 2, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 18 DAY, '12:00:00', 9000.00, 'cash', 'completed', 0.00, 9000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 9, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 17 DAY, '08:00:00', 350.00, 'cash', 'completed', 0.00, 400.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 35, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 17 DAY, '16:45:00', 3000.00, 'card', 'completed', 0.00, 3000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 3, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 16 DAY, '12:45:00', 310.00, 'cash', 'completed', 0.00, 400.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 62, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 15 DAY, '08:45:00', 450.00, 'cash', 'completed', 0.00, 500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 90, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 15 DAY, '11:15:00', 1680.00, 'card', 'completed', 0.00, 1680.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_AMOX, 84, 20.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 15 DAY, '19:00:00', 300.00, 'cash', 'completed', 0.00, 300.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 60, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 14 DAY, '15:00:00', 3900.00, 'card', 'completed', 0.00, 3900.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 39, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 14 DAY, '16:00:00', 610.00, 'cash', 'completed', 0.00, 700.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 61, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 13 DAY, '15:00:00', 2800.00, 'cash', 'completed', 0.00, 2800.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 28, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 13 DAY, '19:00:00', 340.00, 'qr', 'completed', 0.00, 340.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 68, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 12 DAY, '15:45:00', 180.00, 'card', 'completed', 0.00, 180.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 18, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 12 DAY, '19:00:00', 1320.00, 'qr', 'completed', 0.00, 1320.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_AMOX, 66, 20.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 11 DAY, '09:00:00', 380.00, 'card', 'completed', 0.00, 380.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 76, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 11 DAY, '17:30:00', 11000.00, 'cash', 'completed', 0.00, 11000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 11, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 10 DAY, '11:30:00', 7000.00, 'card', 'completed', 0.00, 7000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 7, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 10 DAY, '20:00:00', 345.00, 'cash', 'completed', 0.00, 400.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 69, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 9 DAY, '13:15:00', 870.00, 'card', 'completed', 0.00, 870.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 87, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 8 DAY, '12:45:00', 5000.00, 'qr', 'completed', 0.00, 5000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 5, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 8 DAY, '14:30:00', 5000.00, 'cash', 'completed', 0.00, 5000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 5, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 7 DAY, '11:00:00', 6000.00, 'cash', 'completed', 0.00, 6000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 60, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 6 DAY, '12:00:00', 20000.00, 'card', 'completed', 2000.00, 18000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 20, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 5 DAY, '09:40:00', 4000.00, 'cash', 'completed', 0.00, 4000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 40, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 5 DAY, '16:20:00', 3000.00, 'card', 'completed', 0.00, 3000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 30, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 4 DAY, '10:15:00', 9000.00, 'cash', 'completed', 0.00, 9000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 9, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 2 DAY, '10:00:00', 2000.00, 'cash', 'completed', 0.00, 2000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 20, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 2 DAY, '14:30:00', 1000.00, 'qr', 'completed', 0.00, 1000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 10, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 1 DAY, '09:10:00', 12000.00, 'cash', 'completed', 0.00, 12000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 10, 1000.00), (@o, @b_WATR, 20, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 1 DAY, '11:25:00', 3500.00, 'card', 'completed', 0.00, 3500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 10, 250.00), (@o, @b_WATR, 10, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 1 DAY, '15:50:00', 1500.00, 'qr', 'completed', 0.00, 1500.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 1, 1000.00), (@o, @b_PARA, 100, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '09:05:00', 100.00, 'cash', 'completed', 0.00, 100.00, 'Nimal Perera', '0771234567', @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PARA, 20, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '09:30:00', 5300.00, 'cash', 'completed', 0.00, 5300.00, 'Dilini Perera', '0701234567', @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 5, 1000.00), (@o, @b_WATR, 3, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '10:20:00', 1200.00, 'card', 'completed', 100.00, 1100.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 4, 250.00), (@o, @b_PARA, 40, 5.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '12:40:00', 800.00, 'qr', 'completed', 0.00, 800.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_AMOX, 30, 20.00), (@o, @b_CETI, 20, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '13:15:00', 200.00, 'cash', 'completed', 0.00, 200.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_WATR, 2, 100.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '16:00:00', 10000.00, 'cash', 'cancelled', 0.00, 10000.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_MILK, 10, 1000.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '17:30:00', 100.00, 'card', 'completed', 0.00, 100.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_CETI, 10, 10.00);

INSERT INTO Orders (order_date, order_time, total_amount, payment_method, order_status, discount, amount_paid, customer_name, customer_mobile, user_id)
VALUES (CURDATE() - INTERVAL 0 DAY, '19:05:00', 250.00, 'qr', 'completed', 0.00, 250.00, NULL, NULL, @uid);
SET @o = LAST_INSERT_ID();
INSERT INTO Order_Details (order_id, batch_id, bought_quantity, unit_sell_price) VALUES (@o, @b_PAST, 1, 250.00);

-- ---------------------------------------------------------------- cash expenses
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2500.00, 'Electricity bill', '10:00:00', CURDATE() - INTERVAL 0 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 4000.00, 'Agent stock, pay later (still owed)', '10:00:00', CURDATE() - INTERVAL 0 DAY, @uid, 'CASH', CURDATE() + INTERVAL 2 DAY, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 5000.00, 'Staff salary advance', '10:00:00', CURDATE() - INTERVAL 1 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 6500.00, 'Shop rent, part payment', '10:00:00', CURDATE() - INTERVAL 2 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 7000.00, 'Cleaning and shop supplies', '10:00:00', CURDATE() - INTERVAL 5 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2000.00, 'Agent stock, paid later', '10:00:00', CURDATE() - INTERVAL 6 DAY, @uid, 'CASH', CURDATE() - INTERVAL 4 DAY, CURDATE() - INTERVAL 4 DAY);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 1500.00, 'Tea and snacks', '10:00:00', CURDATE() - INTERVAL 7 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 1200.00, 'Repairs', '10:00:00', CURDATE() - INTERVAL 9 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 800.00, 'Utilities', '10:00:00', CURDATE() - INTERVAL 10 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2500.00, 'Packaging', '10:00:00', CURDATE() - INTERVAL 11 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 9000.00, 'Transport', '10:00:00', CURDATE() - INTERVAL 14 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 3500.00, 'Packaging', '10:00:00', CURDATE() - INTERVAL 15 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2500.00, 'Cleaning', '10:00:00', CURDATE() - INTERVAL 16 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2500.00, 'Packaging', '10:00:00', CURDATE() - INTERVAL 18 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 9000.00, 'Cleaning', '10:00:00', CURDATE() - INTERVAL 35 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 3500.00, 'Utilities', '10:00:00', CURDATE() - INTERVAL 35 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 3500.00, 'Packaging', '10:00:00', CURDATE() - INTERVAL 65 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 3500.00, 'Packaging', '10:00:00', CURDATE() - INTERVAL 65 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 800.00, 'Utilities', '10:00:00', CURDATE() - INTERVAL 125 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 800.00, 'Repairs', '10:00:00', CURDATE() - INTERVAL 125 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 1800.00, 'Transport', '10:00:00', CURDATE() - INTERVAL 155 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2500.00, 'Cleaning', '10:00:00', CURDATE() - INTERVAL 155 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2500.00, 'Utilities', '10:00:00', CURDATE() - INTERVAL 185 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 800.00, 'Cleaning', '10:00:00', CURDATE() - INTERVAL 185 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 9000.00, 'Repairs', '10:00:00', CURDATE() - INTERVAL 215 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 2500.00, 'Utilities', '10:00:00', CURDATE() - INTERVAL 215 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 9000.00, 'Repairs', '10:00:00', CURDATE() - INTERVAL 245 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 800.00, 'Transport', '10:00:00', CURDATE() - INTERVAL 275 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 1800.00, 'Transport', '10:00:00', CURDATE() - INTERVAL 305 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 3500.00, 'Cleaning', '10:00:00', CURDATE() - INTERVAL 305 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 30000.00, 'Large repair (test loss month)', '10:00:00', CURDATE() - INTERVAL 65 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 30000.00, 'Large repair (test loss month)', '10:00:00', CURDATE() - INTERVAL 155 DAY, @uid, 'CASH', NULL, NULL);
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, cash_pay_date, cash_paid_date)
VALUES ('Cash bill', 30000.00, 'Large repair (test loss month)', '10:00:00', CURDATE() - INTERVAL 245 DAY, @uid, 'CASH', NULL, NULL);

-- ---------------------------------------------------------------- cheque expenses
INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, company, invoice_number, credit_period_days, due_date)
VALUES ('Credit bill', 20000.00, 'Monthly stock, split in 4 cheques', '10:00:00', CURDATE() - INTERVAL 20 DAY, @uid, 'CHECK', 'Hemas Pharmaceuticals', 'INV-HP-2201', 30, CURDATE() + INTERVAL 10 DAY);
SET @e = LAST_INSERT_ID();
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 8000.00, CURDATE() - INTERVAL 20 DAY, 'ISSUED', 'CHK-100201', CURDATE() - INTERVAL 20 DAY, CURDATE() - INTERVAL 19 DAY, CURDATE() - INTERVAL 1 DAY);
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 4000.00, CURDATE() - INTERVAL 20 DAY, 'ISSUED', 'CHK-100202', CURDATE() - INTERVAL 20 DAY, CURDATE() - INTERVAL 19 DAY, CURDATE() - INTERVAL 2 DAY);
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 5000.00, CURDATE() - INTERVAL 20 DAY, 'ISSUED', 'CHK-100203', CURDATE() - INTERVAL 20 DAY, NULL, CURDATE() - INTERVAL 3 DAY);
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 3000.00, CURDATE(), 'ALLOCATED', NULL, NULL, NULL, NULL);

INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, company, invoice_number, credit_period_days, due_date)
VALUES ('Credit bill', 9000.00, 'Antibiotic order', '10:00:00', CURDATE() - INTERVAL 10 DAY, @uid, 'CHECK', 'Cipla Lanka', 'INV-CL-884', 14, CURDATE() + INTERVAL 4 DAY);
SET @e = LAST_INSERT_ID();
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 3000.00, CURDATE() - INTERVAL 10 DAY, 'ISSUED', 'CHK-200411', CURDATE() - INTERVAL 10 DAY, CURDATE() - INTERVAL 9 DAY, CURDATE() - INTERVAL 0 DAY);
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 6000.00, CURDATE() - INTERVAL 10 DAY, 'ISSUED', 'CHK-200412', CURDATE() - INTERVAL 10 DAY, NULL, CURDATE() + INTERVAL 1 DAY);

INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, company, invoice_number, credit_period_days, due_date)
VALUES ('Other', 7000.00, 'Generator repair', '10:00:00', CURDATE() - INTERVAL 6 DAY, @uid, 'CHECK', 'City Electricals', 'INV-CE-77', 0, CURDATE() - INTERVAL 6 DAY);
SET @e = LAST_INSERT_ID();
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 7000.00, CURDATE() - INTERVAL 6 DAY, 'ISSUED', 'CHK-300090', CURDATE() - INTERVAL 6 DAY, NULL, NULL);

INSERT INTO Expens (name, price, note, exp_time, exp_date, user_id, payment_method, company, invoice_number, credit_period_days, due_date)
VALUES ('Credit bill', 40000.00, 'Old order (earlier months)', '10:00:00', CURDATE() - INTERVAL 130 DAY, @uid, 'CHECK', 'Hemas Pharmaceuticals', 'INV-HP-1990', 30, CURDATE() - INTERVAL 100 DAY);
SET @e = LAST_INSERT_ID();
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 25000.00, CURDATE() - INTERVAL 130 DAY, 'ISSUED', 'CHK-090001', CURDATE() - INTERVAL 130 DAY, NULL, CURDATE() - INTERVAL 60 DAY);
INSERT INTO Expense_Checks (exp_id, amount, planned_date, status, check_number, issued_date, handed_over_date, check_due_date)
VALUES (@e, 15000.00, CURDATE() - INTERVAL 130 DAY, 'ISSUED', 'CHK-090002', CURDATE() - INTERVAL 130 DAY, NULL, CURDATE() - INTERVAL 95 DAY);

COMMIT;