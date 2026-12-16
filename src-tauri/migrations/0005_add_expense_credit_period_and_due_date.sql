-- How many days the supplier gives us to pay (the credit period), and the due date worked out
-- from it (the day the expense was recorded + the credit period). Both are optional:
-- existing expenses keep them empty and show "-" as their due date.

ALTER TABLE Expens
    ADD COLUMN credit_period_days INT  NULL AFTER invoice_number,
    ADD COLUMN due_date           DATE NULL AFTER credit_period_days;
