-- Every review's number across the whole app ("No. 0417" on its stub), in
-- the order they were posted: existing reviews by created_at, new ones from
-- a sequence. A deleted review leaves a gap, like a torn-out ticket.
ALTER TABLE reviews ADD COLUMN number bigint;

UPDATE reviews SET number = numbered.n
FROM (SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM reviews) numbered
WHERE reviews.id = numbered.id;

CREATE SEQUENCE reviews_number_seq OWNED BY reviews.number;
SELECT setval('reviews_number_seq', COALESCE((SELECT max(number) FROM reviews), 0) + 1, false);

ALTER TABLE reviews
	ALTER COLUMN number SET DEFAULT nextval('reviews_number_seq'),
	ALTER COLUMN number SET NOT NULL;

CREATE UNIQUE INDEX reviews_number_key ON reviews (number);
