# Database migrations

Files run once, in number order, when the app starts (`sqlx::migrate!` in `lib.rs`).
sqlx remembers what already ran in the `_sqlx_migrations` table.

Rules
1. Never edit a migration that has already run on a real database. Add a new file instead.
2. Name new files `0002_what_it_does.sql`, `0003_...`, and so on.
3. MySQL cannot undo a half-finished schema change, so keep ONE change per file.
4. Back up before running a new migration on a real shop database:
   `mysqldump -u <user> -p <database> > backup.sql`
5. The database user the app connects with needs permission to CREATE and ALTER tables.

`0001_initial_schema.sql` builds the whole database. It inserts no data.

## First admin user

A new database has no users, so nobody can log in. Create the first admin by hand
(the password must be an Argon2 hash, the same kind the app stores):

    INSERT INTO Users (username, full_name, password_hash, role)
    VALUES ('admin', 'Shop Admin', '<argon2 hash here>', 'admin');

If a migration fails halfway, fix the database by hand, delete that migration's row from
`_sqlx_migrations`, and start the app again.
