-- Timestamp columns now get their default from the app ($defaultFn) instead of a
-- fixed value baked into the table. SQLite can't drop a column default in place,
-- and the old default is never used (every insert sets created_at/updated_at),
-- so there is nothing to change in the database itself.
SELECT 1;
