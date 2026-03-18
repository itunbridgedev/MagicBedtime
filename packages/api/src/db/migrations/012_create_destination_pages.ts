import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('destination_pages', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('destination_id')
      .notNullable()
      .references('id')
      .inTable('destinations')
      .onDelete('CASCADE');
    table.integer('page_order').notNullable();
    table.text('background_image_url').nullable();
    table.text('narration_html').notNullable().defaultTo('');
    table.jsonb('page_characters').notNullable().defaultTo('[]');
    table.jsonb('animation_paths').notNullable().defaultTo('[]');
    table.jsonb('text_boxes').notNullable().defaultTo('[]');
    table.timestamps(true, true);
    table.unique(['destination_id', 'page_order']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('destination_pages');
}
