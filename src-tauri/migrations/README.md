# Database migrations

Files run once, in number order, when the app starts (`sqlx::migrate!` in `lib.rs`).
sqlx remembers what already ran in the `_sqlx_migrations` table.

Rules
1. Never edit a migration that has already run on a real database. Add a new file instead.
2. Name new files `0007_what_it_does.sql`, `0008_...`, and so on.
3. MySQL cannot undo a half-finished schema change, so keep ONE change per file.
4. Back up before the first run on a real shop database:
   `mysqldump -u <user> -p <database> > backup.sql`

`0001` is kept free for the baseline (the tables that existed before migrations).
New installs need it; see the notes next to the migration setup.
