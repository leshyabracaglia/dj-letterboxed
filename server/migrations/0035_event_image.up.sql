-- An event's picture: the flyer from Resident Advisor when the event was
-- first logged from an RA night. Null for events named by hand.
ALTER TABLE events ADD COLUMN image_url text;
