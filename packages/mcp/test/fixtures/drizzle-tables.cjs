/** Tables of a Drizzle app. Takes the modules, so that both the CommonJS and ESM builds are tested. */
module.exports = ({ sql }, { index, integer, pgSchema, pgTable, primaryKey, text }) => {
  const users = pgTable(
    'users',
    {
      id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
      firstName: text('first_name').notNull(),
      role: text('role', { enum: ['admin', 'user'] }).default('user'),
      code: text('code')
        .unique()
        .default(sql`gen_random_uuid()`),
    },
    (table) => [index('by_name').on(table.firstName)],
  );
  const posts = pgSchema('blog').table(
    'posts',
    {
      userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
      slug: text('slug').notNull(),
    },
    (table) => [primaryKey({ columns: [table.userId, table.slug] })],
  );
  return { users, posts };
};
