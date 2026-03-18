import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('sessions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.text('child_name').notNullable();
    table.text('gender').notNullable().checkIn(['boy', 'girl']);
    table.uuid('character_id').nullable().references('id').inTable('characters');
    table.uuid('destination_id').nullable().references('id').inTable('destinations');
    table.uuid('story_template_id').nullable().references('id').inTable('story_templates');
    table.text('original_photo_url').nullable();
    table.text('processed_face_url').nullable();
    table.jsonb('face_landmarks').nullable();
    table.jsonb('manual_offset').nullable();
    table
      .text('status')
      .notNullable()
      .defaultTo('pending')
      .checkIn(['pending', 'processing', 'ready', 'error']);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('expires_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.raw("now() + interval '24 hours'"));
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('sessions');
}
