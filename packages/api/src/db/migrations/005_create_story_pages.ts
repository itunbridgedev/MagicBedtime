import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('story_pages', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('story_template_id')
      .notNullable()
      .references('id')
      .inTable('story_templates')
      .onDelete('CASCADE');
    table.integer('page_number').notNullable();
    table.text('background_svg_url').notNullable();
    table.text('overlay_svg_url').nullable();
    table.text('narrative_template').notNullable();
    table.text('character_pose').notNullable().defaultTo('walking');
    table.jsonb('animation_path').nullable();
    table.text('applies_to_gender').nullable().checkIn(['boy', 'girl']);
    table.uuid('applies_to_character_id').nullable();
    table.uuid('applies_to_destination_id').nullable();
    table.unique(['story_template_id', 'page_number']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('story_pages');
}
