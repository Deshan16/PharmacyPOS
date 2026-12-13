-- Existing users have no full name yet: use their username until someone edits it.
UPDATE Users SET full_name = username WHERE full_name IS NULL;
