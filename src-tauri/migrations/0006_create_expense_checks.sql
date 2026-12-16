-- One expense paid by check is a set of checks (e.g. Rs. 125,000 = 40,000 + 40,000 + 45,000),
-- each written on a different day because only so much check value can be issued per day.
--
--   ALLOCATED : planned, but not written yet. `planned_date` is the day it is meant to be written.
--   ISSUED    : written. `check_number` and `issued_date` are filled in at that moment.
--
-- A day's check total (for the daily check limit) counts ALLOCATED checks on their planned_date
-- and ISSUED checks on their issued_date.

CREATE TABLE Expense_Checks (
    check_id       INT AUTO_INCREMENT PRIMARY KEY,
    exp_id         INT            NOT NULL,
    amount         DECIMAL(10, 2) NOT NULL,
    planned_date   DATE           NOT NULL,
    status         ENUM('ALLOCATED', 'ISSUED') NOT NULL DEFAULT 'ALLOCATED',
    check_number   VARCHAR(30)    NULL,
    issued_date    DATE           NULL,
    check_due_date DATE           NULL,
    FOREIGN KEY (exp_id) REFERENCES Expens (exp_id) ON DELETE CASCADE,
    INDEX idx_expense_checks_planned (status, planned_date),
    INDEX idx_expense_checks_issued  (status, issued_date)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
