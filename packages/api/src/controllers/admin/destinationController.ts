import type { Request, Response, NextFunction } from 'express';
import db from '../../config/database';
import type { CreateDestinationInput, UpdateDestinationInput } from '@magic-bedtime/shared';

export async function listDestinations(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const destinations = await db('destinations').orderBy('sort_order', 'asc').select('*');
    res.json({ data: destinations, error: null });
  } catch (err) {
    next(err);
  }
}

export async function createDestination(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as CreateDestinationInput;
    const [destination] = await db('destinations')
      .insert({
        name: body.name,
        is_active: body.is_active ?? true,
        sort_order: body.sort_order ?? 0,
        preview_svg_url: body.preview_svg_url ?? null,
        cover_image_url: body.cover_image_url ?? null,
      })
      .returning('*');
    res.status(201).json({ data: destination, error: null });
  } catch (err) {
    next(err);
  }
}

export async function getDestination(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const destination = await db('destinations').where({ id: req.params.id }).first();
    if (!destination) {
      res.status(404).json({ data: null, error: { message: 'Destination not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: destination, error: null });
  } catch (err) {
    next(err);
  }
}

export async function updateDestination(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as UpdateDestinationInput;
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = body.name;
    if (body.is_active !== undefined) update.is_active = body.is_active;
    if (body.sort_order !== undefined) update.sort_order = body.sort_order;
    if (body.preview_svg_url !== undefined) update.preview_svg_url = body.preview_svg_url;
    if (body.cover_image_url !== undefined) update.cover_image_url = body.cover_image_url;
    update.updated_at = new Date().toISOString();

    const [destination] = await db('destinations')
      .where({ id: req.params.id })
      .update(update)
      .returning('*');

    if (!destination) {
      res.status(404).json({ data: null, error: { message: 'Destination not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: destination, error: null });
  } catch (err) {
    next(err);
  }
}

export async function deleteDestination(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const deleted = await db('destinations').where({ id: req.params.id }).delete();
    if (!deleted) {
      res.status(404).json({ data: null, error: { message: 'Destination not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: { deleted: true }, error: null });
  } catch (err) {
    next(err);
  }
}
