import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('destinations', (table) => {
    table.text('cover_image_url').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('destinations', (table) => {
    table.dropColumn('cover_image_url');
  });
}
