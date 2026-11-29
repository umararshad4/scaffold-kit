CREATE TABLE IF NOT EXISTS `scaffold_kit_examples` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL
);
--> statement-breakpoint
-- Refuse to record the baseline for a differently shaped developer-owned table.
CREATE TEMP TABLE scaffold_kit_baseline_guard (
  matches INTEGER NOT NULL CONSTRAINT existing_table_differs_from_starter_baseline CHECK (matches = 1)
);
--> statement-breakpoint
INSERT INTO scaffold_kit_baseline_guard
SELECT count(*) = 2 AND sum(
  CASE WHEN lower(type) = 'text' AND "notnull" = 1 AND
    ((name = 'id' AND pk = 1) OR (name = 'label' AND pk = 0))
  THEN 1 ELSE 0 END
) = 2
FROM pragma_table_info('scaffold_kit_examples');
--> statement-breakpoint
DROP TABLE temp.scaffold_kit_baseline_guard;
