-- An expired batch that has been sold from cannot be deleted (receipts, sales and profit read its
-- prices through Order_Details), so removing it only marks it. These columns record when and by
-- whom. NULL: not removed. A batch that was never sold from is simply deleted.

ALTER TABLE Batches
    ADD COLUMN removed_at DATETIME NULL,
    ADD COLUMN removed_by INT NULL,
    ADD CONSTRAINT fk_batches_removed_by FOREIGN KEY (removed_by) REFERENCES Users (user_id);
