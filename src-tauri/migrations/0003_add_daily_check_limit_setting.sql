-- Configurable maximum total value of checks issued on one calendar day.

CREATE TABLE AppSettings (
    setting_key   VARCHAR(100)  NOT NULL PRIMARY KEY,
    setting_value DECIMAL(10, 2) NOT NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO AppSettings (setting_key, setting_value)
VALUES ('daily_check_limit', 160000.00);
