import type { Knex } from 'knex';
import bcrypt from 'bcrypt';

const PLACEHOLDER_SVG = 'https://placeholder.magicbedtime.com/placeholder.svg';

export async function seed(knex: Knex): Promise<void> {
  // ─── Wipe existing data in correct FK order ───────────────────────────────
  await knex('sessions').del();
  await knex('story_pages').del();
  await knex('story_templates').del();
  await knex('character_poses').del();
  await knex('characters').del();
  await knex('destinations').del();
  await knex('admin_users').del();

  // ─── Characters ───────────────────────────────────────────────────────────
  const characterRows = [
    {
      name: 'Dragon',
      sort_order: 0,
      face_void: JSON.stringify({ x: 120, y: 60, width: 80, height: 70, shape: 'ellipse', rotation: 0 }),
    },
    {
      name: 'Fairy',
      sort_order: 1,
      face_void: JSON.stringify({ x: 110, y: 50, width: 60, height: 65, shape: 'ellipse', rotation: 0 }),
    },
    {
      name: 'Tiger',
      sort_order: 2,
      face_void: JSON.stringify({ x: 115, y: 55, width: 70, height: 65, shape: 'ellipse', rotation: 0 }),
    },
    {
      name: 'Unicorn',
      sort_order: 3,
      face_void: JSON.stringify({ x: 125, y: 65, width: 75, height: 70, shape: 'ellipse', rotation: 0 }),
    },
    {
      name: 'Knight',
      sort_order: 4,
      face_void: JSON.stringify({ x: 118, y: 58, width: 68, height: 72, shape: 'ellipse', rotation: 0 }),
    },
    {
      name: 'Mermaid',
      sort_order: 5,
      face_void: JSON.stringify({ x: 112, y: 52, width: 65, height: 68, shape: 'ellipse', rotation: 0 }),
    },
  ];

  const characters = await knex('characters')
    .insert(
      characterRows.map((c) => ({
        name: c.name,
        is_active: true,
        sort_order: c.sort_order,
        face_void: knex.raw(`?::jsonb`, [c.face_void]),
      }))
    )
    .returning('*');

  // Insert default walking pose for each character
  await knex('character_poses').insert(
    characters.map((c) => ({
      character_id: c.id,
      pose: 'walking',
      frame1_svg_url: PLACEHOLDER_SVG,
      frame2_svg_url: PLACEHOLDER_SVG,
      frame_duration_ms: 400,
    }))
  );

  // ─── Destinations ─────────────────────────────────────────────────────────
  await knex('destinations').insert([
    {
      name: 'Candy Kingdom',
      is_active: true,
      sort_order: 0,
      preview_svg_url: PLACEHOLDER_SVG,
    },
    {
      name: 'Under the Sea',
      is_active: true,
      sort_order: 1,
      preview_svg_url: PLACEHOLDER_SVG,
    },
    {
      name: 'Enchanted Forest',
      is_active: true,
      sort_order: 2,
      preview_svg_url: PLACEHOLDER_SVG,
    },
    {
      name: 'Mountain Cave',
      is_active: true,
      sort_order: 3,
      preview_svg_url: PLACEHOLDER_SVG,
    },
  ]);

  // ─── Story Template ───────────────────────────────────────────────────────
  const [template] = await knex('story_templates')
    .insert({
      title: 'The Magic Potion Adventure',
      is_active: true,
    })
    .returning('*');

  // ─── Story Pages ──────────────────────────────────────────────────────────
  await knex('story_pages').insert([
    {
      story_template_id: template.id,
      page_number: 1,
      background_svg_url: PLACEHOLDER_SVG,
      overlay_svg_url: null,
      narrative_template:
        'Once upon a time, {{childName}} was playing in the park on a warm, golden afternoon. ' +
        'The sun shone brightly and a gentle breeze rustled through the trees. ' +
        '{{pronoun_cap}} laughed and twirled, wondering what adventures the day might bring.',
      character_pose: 'standing',
      animation_path: null,
      applies_to_gender: null,
      applies_to_character_id: null,
      applies_to_destination_id: null,
    },
    {
      story_template_id: template.id,
      page_number: 2,
      background_svg_url: PLACEHOLDER_SVG,
      overlay_svg_url: null,
      narrative_template:
        'Suddenly, {{childName}} spotted something extraordinary — a magical glowing box ' +
        'sitting right in the middle of the path, shimmering with every colour of the rainbow. ' +
        '{{pronoun_cap}} crept closer, heart beating fast with curiosity.',
      character_pose: 'walking',
      animation_path: JSON.stringify({
        d: 'M 50 300 Q 200 300 300 250',
        duration_ms: 3000,
        timing: 'ease-in-out',
      }),
      applies_to_gender: null,
      applies_to_character_id: null,
      applies_to_destination_id: null,
    },
    {
      story_template_id: template.id,
      page_number: 3,
      background_svg_url: PLACEHOLDER_SVG,
      overlay_svg_url: null,
      narrative_template:
        'With trembling hands, {{childName}} opened the magical box. Inside were six tiny bottles, ' +
        'each filled with a swirling, sparkling potion in a different colour. ' +
        'A note tucked inside read: "One sip and your truest adventure begins!"',
      character_pose: 'standing',
      animation_path: null,
      applies_to_gender: null,
      applies_to_character_id: null,
      applies_to_destination_id: null,
    },
    {
      story_template_id: template.id,
      page_number: 4,
      background_svg_url: PLACEHOLDER_SVG,
      overlay_svg_url: null,
      narrative_template:
        '{{childName}} chose the brightest bottle and took a tiny sip. ' +
        'A warm, tingling magic spread from {{possessivePronoun}} toes all the way to the tips of {{possessivePronoun}} fingers. ' +
        'Stars and sparkles swirled around {{pronoun}} as {{pronoun}} began to transform into {{characterName}}!',
      character_pose: 'dancing',
      animation_path: JSON.stringify({
        d: 'M 300 250 C 350 200 400 150 350 100',
        duration_ms: 4000,
        timing: 'ease-in-out',
      }),
      applies_to_gender: null,
      applies_to_character_id: null,
      applies_to_destination_id: null,
    },
    {
      story_template_id: template.id,
      page_number: 5,
      background_svg_url: PLACEHOLDER_SVG,
      overlay_svg_url: null,
      narrative_template:
        'The transformation was complete! {{childName}} was now the most magnificent {{characterName}} ' +
        'the world had ever seen. In a flash of brilliant light, {{pronoun}} was whisked away — ' +
        'soaring and spinning through the sky — all the way to {{destinationName}}!',
      character_pose: 'flying',
      animation_path: JSON.stringify({
        d: 'M 350 100 Q 500 50 700 200 T 900 150',
        duration_ms: 5000,
        timing: 'ease-in-out',
      }),
      applies_to_gender: null,
      applies_to_character_id: null,
      applies_to_destination_id: null,
    },
    {
      story_template_id: template.id,
      page_number: 6,
      background_svg_url: PLACEHOLDER_SVG,
      overlay_svg_url: null,
      narrative_template:
        'And so {{childName}}, now a brave and wonderful {{characterName}}, landed softly in {{destinationName}}. ' +
        'The most amazing adventure was only just beginning, and {{pronoun}} knew — ' +
        'with a smile as wide as the horizon — that {{possessivePronoun}} story would be one for the ages. ' +
        'Sweet dreams, {{childName}}.',
      character_pose: 'standing',
      animation_path: null,
      applies_to_gender: null,
      applies_to_character_id: null,
      applies_to_destination_id: null,
    },
  ]);

  // ─── Admin user ───────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('admin1234', 12);
  await knex('admin_users').insert({
    email: 'admin@magicbedtime.com',
    password_hash: passwordHash,
  });

  console.log('[Seed] Initial content seeded successfully');
}
