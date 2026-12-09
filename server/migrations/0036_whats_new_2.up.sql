-- "What's new" version 2 (components/WhatsNewSheet.tsx): every account
-- that exists now hasn't seen it; accounts made from here on start past it.
ALTER TABLE users ALTER COLUMN whats_new_seen SET DEFAULT 2;
