-- Who the money was paid to (company), the supplier's invoice number, and the number of the
-- check when an expense is paid by check. All optional: existing expenses keep them empty.

ALTER TABLE Expens
    ADD COLUMN company        VARCHAR(150) NULL AFTER name,
    ADD COLUMN invoice_number VARCHAR(50)  NULL AFTER company,
    ADD COLUMN check_number   VARCHAR(30)  NULL AFTER payment_method;
