import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('story_pages', (table) => {
    table.string('name', 100).nullable().defaultTo(null);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('story_pages', (table) => {
    table.dropColumn('name');
  });
}
