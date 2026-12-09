-- The device's time zone (an IANA name, "America/New_York"), sent with its
-- push token, so the Sunday "how was your weekend?" push arrives at 1pm
-- where the person is. Null from builds that don't send it, and for names
-- Postgres doesn't know. weekend_nudged_at is when that push last went out;
-- see server/internal/httpapi/weekend.go.
ALTER TABLE push_tokens ADD COLUMN timezone text;
ALTER TABLE users ADD COLUMN weekend_nudged_at timestamptz;
