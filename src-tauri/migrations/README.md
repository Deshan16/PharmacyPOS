# Database migrations

Files run once, in number order, when the app starts (`sqlx::migrate!` in `lib.rs`).
sqlx remembers what already ran in the `_sqlx_migrations` table.

Rules
1. Never edit a migration that has already run on a real database. Add a new file instead.
2. Name new files `0007_what_it_does.sql`, `0008_...`, and so on.
3. MySQL cannot undo a half-finished schema change, so keep ONE change per file.
4. Back up before the first run on a real shop database:
   `mysqldump -u <user> -p <database> > backup.sql`

`0001_baseline.sql` builds the original tables on a brand new database. On the shop's existing
database every statement is `CREATE TABLE IF NOT EXISTS`, so it changes nothing there.
It inserts no data: a new install still needs its first admin user created by hand.

If a migration fails halfway, fix the database by hand, delete that migration's row from
`_sqlx_migrations`, and start the app again.
