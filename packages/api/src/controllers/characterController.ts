import type { Request, Response, NextFunction } from 'express';
import db from '../config/database';

export async function listCharacters(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const characters = await db('characters')
      .where({ is_active: true })
      .orderBy('sort_order', 'asc')
      .select('*');

    const characterIds = characters.map((c) => c.id);

    const poses =
      characterIds.length > 0
        ? await db('character_poses')
            .whereIn('character_id', characterIds)
            .select('*')
        : [];

    const posesByCharacter = poses.reduce<Record<string, unknown[]>>(
      (acc, pose) => {
        if (!acc[pose.character_id]) acc[pose.character_id] = [];
        acc[pose.character_id].push(pose);
        return acc;
      },
      {}
    );

    const result = characters.map((c) => ({
      ...c,
      poses: posesByCharacter[c.id] ?? [],
    }));

    res.json({ data: result, error: null });
  } catch (err) {
    next(err);
  }
}
