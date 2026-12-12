-- Optional customer details typed in the checkout window (added at the end of Orders).
ALTER TABLE Orders
    ADD COLUMN customer_name   VARCHAR(100) NULL,
    ADD COLUMN customer_mobile VARCHAR(20)  NULL;
