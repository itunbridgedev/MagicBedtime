import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // If player_mode column still exists (013 may not have run), delete creature rows and drop it
  const hasModeColumn = await knex.schema.hasColumn('characters', 'player_mode');
  if (hasModeColumn) {
    await knex('characters').whereNotNull('player_gender').where({ player_mode: 'creature' }).delete();
    await knex.raw('DROP INDEX IF EXISTS characters_player_gender_mode_unique');
    await knex.schema.alterTable('characters', (table) => {
      table.dropColumn('player_mode');
    });
  }

  // For each gender, keep only the row with the lowest sort_order; delete any extras
  await knex.raw(`
    DELETE FROM characters
    WHERE player_gender IS NOT NULL
      AND id NOT IN (
        SELECT DISTINCT ON (player_gender) id
        FROM characters
        WHERE player_gender IS NOT NULL
        ORDER BY player_gender, sort_order ASC
      )
  `);

  // Normalise names
  await knex('characters').where({ player_gender: 'boy' }).update({ name: 'Player (Boy)' });
  await knex('characters').where({ player_gender: 'girl' }).update({ name: 'Player (Girl)' });

  // Ensure the one-per-gender unique index exists
  await knex.raw('DROP INDEX IF EXISTS characters_player_gender_unique');
  await knex.raw(`
    CREATE UNIQUE INDEX characters_player_gender_unique
    ON characters (player_gender)
    WHERE player_gender IS NOT NULL
  `);
}

export async function down(_knex: Knex): Promise<void> {
  // Not reversible
}
