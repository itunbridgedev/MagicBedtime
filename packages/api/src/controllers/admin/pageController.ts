import type { Request, Response, NextFunction } from 'express';
import db from '../../config/database';
import type {
  CreateStoryPageInput,
  UpdateStoryPageInput,
  ReorderPagesInput,
} from '@magic-bedtime/shared';

export async function listPages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { templateId } = req.params;
    const template = await db('story_templates').where({ id: templateId }).first();
    if (!template) {
      res.status(404).json({ data: null, error: { message: 'Template not found', code: 'NOT_FOUND' } });
      return;
    }
    const pages = await db('story_pages')
      .where({ story_template_id: templateId })
      .orderBy('page_number', 'asc')
      .select('*');
    res.json({ data: pages, error: null });
  } catch (err) {
    next(err);
  }
}

export async function createPage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { templateId } = req.params;
    const template = await db('story_templates').where({ id: templateId }).first();
    if (!template) {
      res.status(404).json({ data: null, error: { message: 'Template not found', code: 'NOT_FOUND' } });
      return;
    }

    const body = req.body as CreateStoryPageInput;

    const [page] = await db('story_pages')
      .insert({
        story_template_id: templateId,
        page_number: body.page_number,
        name: body.name ?? null,
        background_svg_url: body.background_svg_url,
        overlay_svg_url: body.overlay_svg_url ?? null,
        narrative_template: body.narrative_template,
        character_pose: body.character_pose ?? 'walking',
        animation_path: body.animation_path ? JSON.stringify(body.animation_path) : null,
        applies_to_gender: body.applies_to_gender ?? null,
        applies_to_character_id: body.applies_to_character_id ?? null,
        applies_to_destination_id: body.applies_to_destination_id ?? null,
      })
      .returning('*');

    res.status(201).json({ data: page, error: null });
  } catch (err) {
    next(err);
  }
}

export async function getPage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { templateId, pageId } = req.params;
    const page = await db('story_pages')
      .where({ id: pageId, story_template_id: templateId })
      .first();
    if (!page) {
      res.status(404).json({ data: null, error: { message: 'Page not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: page, error: null });
  } catch (err) {
    next(err);
  }
}

export async function updatePage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { templateId, pageId } = req.params;
    const body = req.body as UpdateStoryPageInput;

    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = body.name;
    if (body.page_number !== undefined) update.page_number = body.page_number;
    if (body.background_svg_url !== undefined) update.background_svg_url = body.background_svg_url;
    if (body.overlay_svg_url !== undefined) update.overlay_svg_url = body.overlay_svg_url;
    if (body.narrative_template !== undefined) update.narrative_template = body.narrative_template;
    if (body.character_pose !== undefined) update.character_pose = body.character_pose;
    if (body.animation_path !== undefined)
      update.animation_path = body.animation_path ? JSON.stringify(body.animation_path) : null;
    if (body.applies_to_gender !== undefined) update.applies_to_gender = body.applies_to_gender;
    if (body.applies_to_character_id !== undefined)
      update.applies_to_character_id = body.applies_to_character_id;
    if (body.applies_to_destination_id !== undefined)
      update.applies_to_destination_id = body.applies_to_destination_id;

    const [page] = await db('story_pages')
      .where({ id: pageId, story_template_id: templateId })
      .update(update)
      .returning('*');

    if (!page) {
      res.status(404).json({ data: null, error: { message: 'Page not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: page, error: null });
  } catch (err) {
    next(err);
  }
}

export async function deletePage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { templateId, pageId } = req.params;
    const deleted = await db('story_pages')
      .where({ id: pageId, story_template_id: templateId })
      .delete();
    if (!deleted) {
      res.status(404).json({ data: null, error: { message: 'Page not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: { deleted: true }, error: null });
  } catch (err) {
    next(err);
  }
}

export async function reorderPages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { templateId } = req.params;
    const { order } = req.body as ReorderPagesInput;

    const template = await db('story_templates').where({ id: templateId }).first();
    if (!template) {
      res.status(404).json({ data: null, error: { message: 'Template not found', code: 'NOT_FOUND' } });
      return;
    }

    await db.transaction(async (trx) => {
      for (const item of order) {
        await trx('story_pages')
          .where({ id: item.id, story_template_id: templateId })
          .update({ page_number: item.page_number });
      }
    });

    const pages = await db('story_pages')
      .where({ story_template_id: templateId })
      .orderBy('page_number', 'asc')
      .select('*');

    res.json({ data: pages, error: null });
  } catch (err) {
    next(err);
  }
}
