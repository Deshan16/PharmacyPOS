-- Who made the sale. NULL for orders saved before this change.
-- If this fails with "incompatible foreign key", Users.user_id is not a plain signed INT:
-- run SHOW CREATE TABLE Users; and make this column the same type.
ALTER TABLE Orders
    ADD COLUMN user_id INT NULL,
    ADD CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES Users (user_id);
