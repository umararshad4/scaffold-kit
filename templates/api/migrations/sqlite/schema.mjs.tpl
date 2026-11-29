import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const examples = sqliteTable('scaffold_kit_examples', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
});
