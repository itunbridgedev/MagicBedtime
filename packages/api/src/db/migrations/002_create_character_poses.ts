import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('character_poses', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('character_id')
      .notNullable()
      .references('id')
      .inTable('characters')
      .onDelete('CASCADE');
    table
      .text('pose')
      .notNullable()
      .checkIn(['standing', 'walking', 'flying', 'swimming', 'dancing']);
    table.text('frame1_svg_url').notNullable();
    table.text('frame2_svg_url').notNullable();
    table.integer('frame_duration_ms').notNullable().defaultTo(400);
    table.unique(['character_id', 'pose']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('character_poses');
}
