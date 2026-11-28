import { pgTable, text } from 'drizzle-orm/pg-core';

export const examples = pgTable('scaffold_kit_examples', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
});
