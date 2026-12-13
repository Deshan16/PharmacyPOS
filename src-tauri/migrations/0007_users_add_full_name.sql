-- The person's real name (used for the cashier name on receipts).
-- Optional for now so the current "add user" screen keeps working; see 0008 for existing users.
ALTER TABLE Users
    ADD COLUMN full_name VARCHAR(100) NULL AFTER username;
