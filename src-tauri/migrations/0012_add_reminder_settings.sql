-- When the "write your cheques" reminder starts (minutes after midnight; 0 = all day, 1200 = 8:00 PM)
-- and how many minutes pass between reminders. Edited from the Settings window.
INSERT INTO AppSettings (setting_key, setting_value)
VALUES ('reminder_start_minute', 1200), ('reminder_repeat_minutes', 90);
