import type { Request, Response, NextFunction } from 'express';
import db from '../../config/database';
import type {
  CreateDestinationPageInput,
  UpdateDestinationPageInput,
  ReorderDestinationPagesInput,
} from '@magic-bedtime/shared';

function camelToDb(row: Record<string, unknown>): Record<string, unknown> {
  return {
    destination_id: row.destination_id,
    page_order: row.page_order,
    background_image_url: row.background_image_url,
    narration_html: row.narration_html,
    page_characters: row.page_characters,
    animation_paths: row.animation_paths,
    text_boxes: row.text_boxes,
  };
}

function dbToCamel(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    destinationId: row.destination_id,
    pageOrder: row.page_order,
    backgroundImageUrl: row.background_image_url,
    narrationHtml: row.narration_html,
    pageCharacters: row.page_characters ?? [],
    animationPaths: row.animation_paths ?? [],
    textBoxes: row.text_boxes ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listDestinationPages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const destination = await db('destinations').where({ id }).first();
    if (!destination) {
      res.status(404).json({ data: null, error: { message: 'Destination not found', code: 'NOT_FOUND' } });
      return;
    }
    const pages = await db('destination_pages')
      .where({ destination_id: id })
      .orderBy('page_order', 'asc')
      .select('*');
    res.json({ data: pages.map(dbToCamel), error: null });
  } catch (err) {
    next(err);
  }
}

export async function createDestinationPage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const destination = await db('destinations').where({ id }).first();
    if (!destination) {
      res.status(404).json({ data: null, error: { message: 'Destination not found', code: 'NOT_FOUND' } });
      return;
    }

    const body = req.body as CreateDestinationPageInput;
    const [page] = await db('destination_pages')
      .insert({
        destination_id: id,
        page_order: body.page_order,
        background_image_url: body.background_image_url ?? null,
        narration_html: body.narration_html ?? '',
        page_characters: JSON.stringify(body.page_characters ?? []),
        animation_paths: JSON.stringify(body.animation_paths ?? []),
        text_boxes: JSON.stringify(body.text_boxes ?? []),
      })
      .returning('*');

    res.status(201).json({ data: dbToCamel(page), error: null });
  } catch (err) {
    next(err);
  }
}

export async function getDestinationPage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id, pageId } = req.params;
    const page = await db('destination_pages')
      .where({ id: pageId, destination_id: id })
      .first();
    if (!page) {
      res.status(404).json({ data: null, error: { message: 'Page not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: dbToCamel(page), error: null });
  } catch (err) {
    next(err);
  }
}

export async function updateDestinationPage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id, pageId } = req.params;
    const body = req.body as UpdateDestinationPageInput;

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.page_order !== undefined) update.page_order = body.page_order;
    if (body.background_image_url !== undefined) update.background_image_url = body.background_image_url;
    if (body.narration_html !== undefined) update.narration_html = body.narration_html;
    if (body.page_characters !== undefined) update.page_characters = JSON.stringify(body.page_characters);
    if (body.animation_paths !== undefined) update.animation_paths = JSON.stringify(body.animation_paths);
    if (body.text_boxes !== undefined) update.text_boxes = JSON.stringify(body.text_boxes);

    const [page] = await db('destination_pages')
      .where({ id: pageId, destination_id: id })
      .update(update)
      .returning('*');

    if (!page) {
      res.status(404).json({ data: null, error: { message: 'Page not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: dbToCamel(page), error: null });
  } catch (err) {
    next(err);
  }
}

export async function deleteDestinationPage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id, pageId } = req.params;
    const deleted = await db('destination_pages')
      .where({ id: pageId, destination_id: id })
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

export async function reorderDestinationPages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const destination = await db('destinations').where({ id }).first();
    if (!destination) {
      res.status(404).json({ data: null, error: { message: 'Destination not found', code: 'NOT_FOUND' } });
      return;
    }

    const { order } = req.body as ReorderDestinationPagesInput;

    await db.transaction(async (trx) => {
      for (const item of order) {
        await trx('destination_pages')
          .where({ id: item.id, destination_id: id })
          .update({ page_order: item.page_order });
      }
    });

    const pages = await db('destination_pages')
      .where({ destination_id: id })
      .orderBy('page_order', 'asc')
      .select('*');

    res.json({ data: pages.map(dbToCamel), error: null });
  } catch (err) {
    next(err);
  }
}
