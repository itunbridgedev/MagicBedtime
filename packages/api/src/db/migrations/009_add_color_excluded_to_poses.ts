import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('character_poses', (table) => {
    table.jsonb('frame1_color_excluded_classes').nullable();
    table.jsonb('frame2_color_excluded_classes').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('character_poses', (table) => {
    table.dropColumn('frame1_color_excluded_classes');
    table.dropColumn('frame2_color_excluded_classes');
  });
}
