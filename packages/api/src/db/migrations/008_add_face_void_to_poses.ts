import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('character_poses', (table) => {
    table.jsonb('frame1_face_void').nullable();
    table.jsonb('frame2_face_void').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('character_poses', (table) => {
    table.dropColumn('frame1_face_void');
    table.dropColumn('frame2_face_void');
  });
}
