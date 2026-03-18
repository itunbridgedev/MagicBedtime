import type { Request, Response, NextFunction } from 'express';
import db from '../config/database';

export async function listDestinations(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const destinations = await db('destinations')
      .where({ is_active: true })
      .orderBy('sort_order', 'asc')
      .select('*');

    res.json({ data: destinations, error: null });
  } catch (err) {
    next(err);
  }
}
