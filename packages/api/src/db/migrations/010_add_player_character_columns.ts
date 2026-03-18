import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('characters', (table) => {
    table.string('player_gender', 10).nullable();
    table.string('player_mode', 10).nullable();
  });

  await knex.raw(`
    ALTER TABLE characters
      ADD CONSTRAINT characters_player_gender_check
        CHECK (player_gender IN ('boy', 'girl') OR player_gender IS NULL),
      ADD CONSTRAINT characters_player_mode_check
        CHECK (player_mode IN ('human', 'creature') OR player_mode IS NULL)
  `);

  await knex.raw(`
    CREATE UNIQUE INDEX characters_player_gender_mode_unique
    ON characters (player_gender, player_mode)
    WHERE player_gender IS NOT NULL
  `);

  const now = new Date().toISOString();
  const DEFAULT_FACE_VOID = JSON.stringify({
    x: 112, y: 52, width: 176, height: 176, shape: 'ellipse', rotation: 0,
  });

  await knex('characters').insert([
    {
      name: 'Player (Boy Human)',
      is_active: true,
      sort_order: 100,
      face_void: DEFAULT_FACE_VOID,
      player_gender: 'boy',
      player_mode: 'human',
      created_at: now,
      updated_at: now,
    },
    {
      name: 'Player (Boy Creature)',
      is_active: true,
      sort_order: 101,
      face_void: DEFAULT_FACE_VOID,
      player_gender: 'boy',
      player_mode: 'creature',
      created_at: now,
      updated_at: now,
    },
    {
      name: 'Player (Girl Human)',
      is_active: true,
      sort_order: 102,
      face_void: DEFAULT_FACE_VOID,
      player_gender: 'girl',
      player_mode: 'human',
      created_at: now,
      updated_at: now,
    },
    {
      name: 'Player (Girl Creature)',
      is_active: true,
      sort_order: 103,
      face_void: DEFAULT_FACE_VOID,
      player_gender: 'girl',
      player_mode: 'creature',
      created_at: now,
      updated_at: now,
    },
  ]);
}

export async function down(knex: Knex): Promise<void> {
  await knex('characters').whereNotNull('player_gender').delete();
  await knex.raw('DROP INDEX IF EXISTS characters_player_gender_mode_unique');
  await knex.schema.alterTable('characters', (table) => {
    table.dropColumn('player_gender');
    table.dropColumn('player_mode');
  });
}
