import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // Remove the 4-way unique index (gender × mode)
  await knex.raw('DROP INDEX IF EXISTS characters_player_gender_mode_unique');

  // Delete boy-creature and girl-creature rows — the story creature is the wizard-chosen character
  await knex('characters').where({ player_mode: 'creature' }).delete();

  // Rename remaining player characters to simply Boy / Girl
  await knex('characters')
    .where({ player_gender: 'boy', player_mode: 'human' })
    .update({ name: 'Player (Boy)' });
  await knex('characters')
    .where({ player_gender: 'girl', player_mode: 'human' })
    .update({ name: 'Player (Girl)' });

  // Drop player_mode column (also drops characters_player_mode_check automatically)
  await knex.schema.alterTable('characters', (table) => {
    table.dropColumn('player_mode');
  });

  // New unique index: one player character per gender
  await knex.raw(`
    CREATE UNIQUE INDEX characters_player_gender_unique
    ON characters (player_gender)
    WHERE player_gender IS NOT NULL
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS characters_player_gender_unique');
  await knex.schema.alterTable('characters', (table) => {
    table.string('player_mode', 10).nullable();
  });
}
