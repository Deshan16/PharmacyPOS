-- Who recorded the expense. NULL for expenses saved before this change.
ALTER TABLE Expens
    ADD COLUMN user_id INT NULL,
    ADD CONSTRAINT fk_expens_user FOREIGN KEY (user_id) REFERENCES Users (user_id);
