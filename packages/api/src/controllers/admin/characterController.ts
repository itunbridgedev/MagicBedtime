import type { Request, Response, NextFunction } from 'express';
import db from '../../config/database';
import type {
  CreateCharacterInput,
  UpdateCharacterInput,
  CreateCharacterPoseInput,
  UpdateCharacterPoseInput,
} from '@magic-bedtime/shared';

export async function listCharacters(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const characters = await db('characters').orderBy('sort_order', 'asc').select('*');
    const ids = characters.map((c) => c.id);
    const poses = ids.length
      ? await db('character_poses').whereIn('character_id', ids).select('*')
      : [];

    const posesByChar = poses.reduce<Record<string, unknown[]>>((acc, p) => {
      if (!acc[p.character_id]) acc[p.character_id] = [];
      acc[p.character_id].push(p);
      return acc;
    }, {});

    res.json({
      data: characters.map((c) => ({ ...c, poses: posesByChar[c.id] ?? [] })),
      error: null,
    });
  } catch (err) {
    next(err);
  }
}

export async function createCharacter(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as CreateCharacterInput;
    const [character] = await db('characters')
      .insert({
        name: body.name,
        is_active: body.is_active ?? true,
        sort_order: body.sort_order ?? 0,
        face_void: JSON.stringify(body.face_void),
      })
      .returning('*');

    res.status(201).json({ data: character, error: null });
  } catch (err) {
    next(err);
  }
}

export async function getCharacter(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const character = await db('characters').where({ id: req.params.id }).first();
    if (!character) {
      res.status(404).json({ data: null, error: { message: 'Character not found', code: 'NOT_FOUND' } });
      return;
    }
    const poses = await db('character_poses').where({ character_id: character.id }).select('*');
    res.json({ data: { ...character, poses }, error: null });
  } catch (err) {
    next(err);
  }
}

export async function updateCharacter(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as UpdateCharacterInput;
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = body.name;
    if (body.is_active !== undefined) update.is_active = body.is_active;
    if (body.sort_order !== undefined) update.sort_order = body.sort_order;
    if (body.face_void !== undefined) update.face_void = JSON.stringify(body.face_void);
    update.updated_at = new Date().toISOString();

    const [character] = await db('characters')
      .where({ id: req.params.id })
      .update(update)
      .returning('*');

    if (!character) {
      res.status(404).json({ data: null, error: { message: 'Character not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: character, error: null });
  } catch (err) {
    next(err);
  }
}

export async function deleteCharacter(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const deleted = await db('characters').where({ id: req.params.id }).delete();
    if (!deleted) {
      res.status(404).json({ data: null, error: { message: 'Character not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: { deleted: true }, error: null });
  } catch (err) {
    next(err);
  }
}

export async function createPose(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as CreateCharacterPoseInput;
    const character = await db('characters').where({ id: req.params.id }).first();
    if (!character) {
      res.status(404).json({ data: null, error: { message: 'Character not found', code: 'NOT_FOUND' } });
      return;
    }

    const [pose] = await db('character_poses')
      .insert({
        character_id: character.id,
        pose: body.pose,
        frame1_svg_url: body.frame1_svg_url,
        frame2_svg_url: body.frame2_svg_url,
        frame_duration_ms: body.frame_duration_ms ?? 400,
        frame1_face_void: body.frame1_face_void ? JSON.stringify(body.frame1_face_void) : null,
        frame2_face_void: body.frame2_face_void ? JSON.stringify(body.frame2_face_void) : null,
        frame1_color_excluded_classes: body.frame1_color_excluded_classes ? JSON.stringify(body.frame1_color_excluded_classes) : null,
        frame2_color_excluded_classes: body.frame2_color_excluded_classes ? JSON.stringify(body.frame2_color_excluded_classes) : null,
      })
      .returning('*');

    res.status(201).json({ data: pose, error: null });
  } catch (err) {
    next(err);
  }
}

export async function updatePose(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as UpdateCharacterPoseInput;
    const update: Record<string, unknown> = {};
    if (body.frame1_svg_url !== undefined) update.frame1_svg_url = body.frame1_svg_url;
    if (body.frame2_svg_url !== undefined) update.frame2_svg_url = body.frame2_svg_url;
    if (body.frame_duration_ms !== undefined) update.frame_duration_ms = body.frame_duration_ms;
    if (body.frame1_face_void !== undefined) update.frame1_face_void = body.frame1_face_void ? JSON.stringify(body.frame1_face_void) : null;
    if (body.frame2_face_void !== undefined) update.frame2_face_void = body.frame2_face_void ? JSON.stringify(body.frame2_face_void) : null;
    if (body.frame1_color_excluded_classes !== undefined) update.frame1_color_excluded_classes = body.frame1_color_excluded_classes ? JSON.stringify(body.frame1_color_excluded_classes) : null;
    if (body.frame2_color_excluded_classes !== undefined) update.frame2_color_excluded_classes = body.frame2_color_excluded_classes ? JSON.stringify(body.frame2_color_excluded_classes) : null;

    const [pose] = await db('character_poses')
      .where({ character_id: req.params.id, pose: req.params.pose })
      .update(update)
      .returning('*');

    if (!pose) {
      res.status(404).json({ data: null, error: { message: 'Pose not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: pose, error: null });
  } catch (err) {
    next(err);
  }
}

export async function deletePose(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const deleted = await db('character_poses')
      .where({ character_id: req.params.id, pose: req.params.pose })
      .delete();
    if (!deleted) {
      res.status(404).json({ data: null, error: { message: 'Pose not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: { deleted: true }, error: null });
  } catch (err) {
    next(err);
  }
}
