-- "What's new" version 3 (components/WhatsNewSheet.tsx): Beatboxd is now
-- Front Left. Every account that exists now hasn't seen it; accounts made
-- from here on start past it, since they only ever knew the new name.
ALTER TABLE users ALTER COLUMN whats_new_seen SET DEFAULT 3;
