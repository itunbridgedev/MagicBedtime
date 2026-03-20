import Handlebars from 'handlebars';
import db from '../config/database';
import type { GeneratedStoryPage, GenderType, PageCharacterPlacement, PageAnimationPath } from '@magic-bedtime/shared';

// ─── Handlebars helpers ───────────────────────────────────────────────────────

// Capitalise first letter — useful in templates via {{cap someVar}}
Handlebars.registerHelper('cap', (str: string) => {
  if (typeof str !== 'string' || str.length === 0) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
});

// ─── Types ────────────────────────────────────────────────────────────────────

interface StoryContext {
  childName: string;
  characterName: string;
  destinationName: string;
  pronoun: string;
  pronoun_cap: string;
  possessivePronoun: string;
  possessivePronoun_cap: string;
}

interface SessionInfo {
  child_name: string;
  gender: GenderType;
  character_id: string;
  destination_id: string;
  story_template_id?: string | null;
}

interface RawStoryPage {
  id: string;
  story_template_id: string;
  page_number: number;
  background_svg_url: string;
  overlay_svg_url: string | null;
  narrative_template: string;
  character_pose: string;
  animation_path: unknown;
  applies_to_gender: string | null;
  applies_to_character_id: string | null;
  applies_to_destination_id: string | null;
}

// ─── Story Generation ─────────────────────────────────────────────────────────

export async function generateStoryPages(
  session: SessionInfo
): Promise<GeneratedStoryPage[]> {
  // 1. Resolve which story template to use
  let templateId = session.story_template_id ?? null;

  if (!templateId) {
    const template = await db('story_templates')
      .where({ is_active: true })
      .orderBy('created_at', 'asc')
      .first<{ id: string }>();

    if (!template) {
      throw new Error('No active story template found');
    }
    templateId = template.id;
  }

  // 2. Look up character and destination names
  const character = await db('characters')
    .where({ id: session.character_id })
    .first<{ name: string }>();

  const destination = await db('destinations')
    .where({ id: session.destination_id })
    .first<{ name: string }>();

  if (!character) {
    throw new Error(`Character not found: ${session.character_id}`);
  }
  if (!destination) {
    throw new Error(`Destination not found: ${session.destination_id}`);
  }

  // 3. Build pronoun map
  const isBoy = session.gender === 'boy';
  const pronoun = isBoy ? 'he' : 'she';
  const possessivePronoun = isBoy ? 'his' : 'her';

  const context: StoryContext = {
    childName: session.child_name,
    characterName: character.name,
    destinationName: destination.name,
    pronoun,
    pronoun_cap: pronoun.charAt(0).toUpperCase() + pronoun.slice(1),
    possessivePronoun,
    possessivePronoun_cap:
      possessivePronoun.charAt(0).toUpperCase() + possessivePronoun.slice(1),
  };

  // 4. Query story pages, applying specificity filters
  //
  // For each page_number we pick the MOST SPECIFIC matching page:
  //   applies_to_character_id + applies_to_destination_id  (most specific)
  //   applies_to_character_id only
  //   applies_to_destination_id only
  //   applies_to_gender only
  //   applies_to_* all null (generic)
  //
  // We load all candidate pages then resolve per page_number in JS.

  const allPages = await db('story_pages')
    .where({ story_template_id: templateId })
    .orderBy('page_number', 'asc')
    .select<RawStoryPage[]>();

  // Filter: a page is a candidate if it doesn't specify a restriction
  // that the current session doesn't match.
  const candidates = allPages.filter((page) => {
    if (page.applies_to_gender && page.applies_to_gender !== session.gender) return false;
    if (
      page.applies_to_character_id &&
      page.applies_to_character_id !== session.character_id
    )
      return false;
    if (
      page.applies_to_destination_id &&
      page.applies_to_destination_id !== session.destination_id
    )
      return false;
    return true;
  });

  // Group candidates by page_number and pick the most specific one
  const pageMap = new Map<number, RawStoryPage>();

  for (const page of candidates) {
    const existing = pageMap.get(page.page_number);
    if (!existing || specificity(page) > specificity(existing)) {
      pageMap.set(page.page_number, page);
    }
  }

  const selectedPages = Array.from(pageMap.values()).sort(
    (a, b) => a.page_number - b.page_number
  );

  // 5. Render narrative templates through Handlebars
  const generatedPages: GeneratedStoryPage[] = selectedPages.map((page) => {
    const template = Handlebars.compile(page.narrative_template);
    const narrative = template(context);

    return {
      page_number: page.page_number,
      background_svg_url: page.background_svg_url,
      overlay_svg_url: page.overlay_svg_url,
      narrative,
      character_pose: page.character_pose as GeneratedStoryPage['character_pose'],
      animation_path: page.animation_path
        ? (page.animation_path as GeneratedStoryPage['animation_path'])
        : null,
      textBoxes: [],
    };
  });

  return generatedPages;
}

// ─── Destination Pages Generation ─────────────────────────────────────────────

interface RawDestinationPage {
  id: string;
  destination_id: string;
  page_order: number;
  background_image_url: string | null;
  narration_html: string;
  page_characters: unknown;
  animation_paths: unknown;
  text_boxes: unknown;
  created_at: string;
  updated_at: string;
}

/** Strip HTML tags to plain text for the NarrativeText renderer. */
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseJsonField<T>(raw: unknown): T[] {
  if (!raw) return [];
  if (typeof raw === 'string') return JSON.parse(raw) as T[];
  return raw as T[];
}

/**
 * Generate story pages from destination_pages rows.
 * Returns GeneratedStoryPage[] so the existing storybook player works unchanged.
 *
 * Slot resolution:
 *   playerMode='creature' → session.character_id (the child's chosen character)
 *   playerMode='human'    → player character matching session gender (player_gender=session.gender)
 */
export async function generateDestinationPages(
  session: { child_name: string; gender: GenderType; character_id: string; destination_id: string }
): Promise<GeneratedStoryPage[]> {
  const [character, destination, humanChar] = await Promise.all([
    db('characters').where({ id: session.character_id }).first<{ name: string }>(),
    db('destinations').where({ id: session.destination_id }).first<{ name: string }>(),
    db('characters').where({ player_gender: session.gender }).first<{ id: string }>(),
  ]);

  if (!character) throw new Error(`Character not found: ${session.character_id}`);
  if (!destination) throw new Error(`Destination not found: ${session.destination_id}`);

  const isBoy = session.gender === 'boy';
  const pronoun = isBoy ? 'he' : 'she';
  const possessivePronoun = isBoy ? 'his' : 'her';

  const context: StoryContext = {
    childName: session.child_name,
    characterName: character.name,
    destinationName: destination.name,
    pronoun,
    pronoun_cap: pronoun.charAt(0).toUpperCase() + pronoun.slice(1),
    possessivePronoun,
    possessivePronoun_cap: possessivePronoun.charAt(0).toUpperCase() + possessivePronoun.slice(1),
  };

  const rawPages = await db('destination_pages')
    .where({ destination_id: session.destination_id })
    .orderBy('page_order', 'asc')
    .select<RawDestinationPage[]>('*');

  return rawPages.map((page) => {
    // Render Handlebars narration and strip HTML for plain-text display
    const template = Handlebars.compile(page.narration_html);
    const narrative = stripHtml(template(context));

    const pageCharacters = parseJsonField<PageCharacterPlacement>(page.page_characters);
    const animationPaths = parseJsonField<PageAnimationPath>(page.animation_paths);
    const textBoxes = parseJsonField<{ id: string; x: number; y: number; width: number; height: number; text?: string; html?: string }>(page.text_boxes);

    // Pick the active placement: prefer whichever slot has an animation path drawn for it.
    // If neither has a path, fall back to creature then human.
    const placementWithPath = pageCharacters.find(
      (pc) => animationPaths.some((ap) => ap.characterId === pc.characterId)
    );
    const activePlacement =
      placementWithPath ??
      pageCharacters.find((pc) => pc.playerMode === 'creature') ??
      pageCharacters.find((pc) => pc.playerMode === 'human') ??
      pageCharacters[0] ??
      null;

    // Find the animation path for the active placement
    const animPath = activePlacement
      ? animationPaths.find((ap) => ap.characterId === activePlacement.characterId)
      : null;

    // Resolve the actual character to render based on slot type:
    //   creature slot → session.character_id (child's chosen companion)
    //   human slot    → human player character matching session gender
    const activeCharacterId = activePlacement?.playerMode === 'human'
      ? (humanChar?.id ?? session.character_id)
      : session.character_id;

    return {
      page_number: page.page_order,
      background_svg_url: page.background_image_url ?? '',
      overlay_svg_url: null,
      narrative,
      character_id: activePlacement ? activeCharacterId : null,
      character_pose: activePlacement
        ? ((animPath?.anchors?.[0]?.pose ?? activePlacement.pose) as GeneratedStoryPage['character_pose'])
        : null,
      animation_path: animPath ? (() => {
        // Compute total duration from per-anchor data; fall back to deprecated top-level field
        const totalMs = animPath.anchors?.length
          ? animPath.anchors.slice(0, -1).reduce((s, a) => s + a.duration_ms, 0)
          : (animPath.duration_ms ?? 3000);
        const defaultTiming = animPath.anchors?.[0]?.timing ?? animPath.timing ?? 'ease-in-out';
        return { d: animPath.d, duration_ms: totalMs, timing: defaultTiming, anchors: animPath.anchors };
      })() : null,
      textBoxes: textBoxes.map((tb) => ({
        x: tb.x,
        y: tb.y,
        width: tb.width,
        height: tb.height,
        text: (() => {
          const raw = tb.text ?? tb.html ?? '';
          try { return Handlebars.compile(raw)(context); } catch { return raw; }
        })(),
      })),
    };
  });
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function specificity(page: RawStoryPage): number {
  let score = 0;
  if (page.applies_to_character_id) score += 4;
  if (page.applies_to_destination_id) score += 2;
  if (page.applies_to_gender) score += 1;
  return score;
}
