CREATE TABLE IF NOT EXISTS "scaffold_kit_examples" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL
);
--> statement-breakpoint
-- The previous starter initialized this table before it had migration history.
-- Adopt that schema only when its columns and primary key still match.
DO $baseline$
DECLARE
  model regclass := 'scaffold_kit_examples'::regclass;
BEGIN
  IF (SELECT count(*) FROM pg_attribute WHERE attrelid = model AND attnum > 0 AND NOT attisdropped) <> 2
    OR NOT EXISTS (
      SELECT 1 FROM pg_attribute a JOIN pg_constraint c ON c.conrelid = a.attrelid
      WHERE a.attrelid = model AND a.attname = 'id' AND a.atttypid = 'text'::regtype
        AND a.attnotnull AND c.contype = 'p' AND c.conkey = ARRAY[a.attnum]
    )
    OR NOT EXISTS (
      SELECT 1 FROM pg_attribute WHERE attrelid = model AND attname = 'label'
        AND atttypid = 'text'::regtype AND attnotnull
    )
  THEN
    RAISE EXCEPTION 'Existing scaffold_kit_examples table differs from the starter migration baseline';
  END IF;
END;
$baseline$;
