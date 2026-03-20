import type { Request, Response, NextFunction } from 'express';
import db from '../config/database';
import { generateStoryPages, generateDestinationPages } from '../services/storyGenerationService';
import { getUploadRecord } from './uploadController';
import type { CreateSessionInput } from '@magic-bedtime/shared';

export async function createSession(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as CreateSessionInput;

    // Validate that character and destination exist
    const [character, destination] = await Promise.all([
      db('characters').where({ id: body.character_id, is_active: true }).first(),
      db('destinations').where({ id: body.destination_id, is_active: true }).first(),
    ]);

    if (!character) {
      res.status(400).json({
        data: null,
        error: { message: 'Character not found or inactive', code: 'INVALID_CHARACTER' },
      });
      return;
    }

    if (!destination) {
      res.status(400).json({
        data: null,
        error: { message: 'Destination not found or inactive', code: 'INVALID_DESTINATION' },
      });
      return;
    }

    // Resolve upload info if provided
    let original_photo_url: string | null = null;
    let processed_face_url: string | null = null;
    let face_landmarks: unknown = null;
    let manual_offset: unknown = null;
    let composited_frames: Record<string, string> | null = null;

    if (body.upload_id) {
      const upload = getUploadRecord(body.upload_id);
      if (upload) {
        original_photo_url = upload.original_url;
        processed_face_url = upload.processed_url;
        face_landmarks = upload.landmarks;
        manual_offset = upload.manual_offset;
        composited_frames = Object.keys(upload.composited_frames).length > 0
          ? upload.composited_frames
          : null;
      }
    }

    // Resolve story template
    let story_template_id = body.story_template_id ?? null;
    if (!story_template_id) {
      const template = await db('story_templates')
        .where({ is_active: true })
        .orderBy('created_at', 'asc')
        .first<{ id: string }>();
      if (template) {
        story_template_id = template.id;
      }
    }

    const [session] = await db('sessions')
      .insert({
        child_name: body.child_name,
        gender: body.gender,
        character_id: body.character_id,
        destination_id: body.destination_id,
        story_template_id,
        original_photo_url,
        processed_face_url,
        face_landmarks: face_landmarks ? JSON.stringify(face_landmarks) : null,
        manual_offset: manual_offset ? JSON.stringify(manual_offset) : null,
        composited_frames: composited_frames ? JSON.stringify(composited_frames) : null,
        status: 'pending',
      })
      .returning('*');

    // Immediately generate story pages and mark ready (Phase 1: synchronous)
    try {
      await db('sessions').where({ id: session.id }).update({ status: 'processing' });

      // Prefer destination_pages if the destination has any; fall back to story templates
      const hasDestinationPages = await db('destination_pages')
        .where({ destination_id: session.destination_id })
        .first<{ id: string }>('id');

      const pages = hasDestinationPages
        ? await generateDestinationPages({
            child_name: session.child_name,
            gender: session.gender,
            character_id: session.character_id,
            destination_id: session.destination_id,
          })
        : await generateStoryPages({
            child_name: session.child_name,
            gender: session.gender,
            character_id: session.character_id,
            destination_id: session.destination_id,
            story_template_id: session.story_template_id,
          });

      await db('sessions')
        .where({ id: session.id })
        .update({ status: 'ready' });

      const updatedSession = await db('sessions').where({ id: session.id }).first();

      res.status(201).json({
        data: { session: updatedSession, pages },
        error: null,
      });
    } catch (genErr) {
      await db('sessions').where({ id: session.id }).update({ status: 'error' });
      throw genErr;
    }
  } catch (err) {
    next(err);
  }
}

export async function getSession(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { sessionId } = req.params;

    const session = await db('sessions').where({ id: sessionId }).first();

    if (!session) {
      res.status(404).json({
        data: null,
        error: { message: 'Session not found', code: 'NOT_FOUND' },
      });
      return;
    }

    res.json({ data: session, error: null });
  } catch (err) {
    next(err);
  }
}

export async function getSessionPages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { sessionId } = req.params;

    const session = await db('sessions').where({ id: sessionId }).first();

    if (!session) {
      res.status(404).json({
        data: null,
        error: { message: 'Session not found', code: 'NOT_FOUND' },
      });
      return;
    }

    if (session.status !== 'ready') {
      res.status(202).json({
        data: { status: session.status, pages: null },
        error: null,
      });
      return;
    }

    const hasDestPages = await db('destination_pages')
      .where({ destination_id: session.destination_id })
      .first<{ id: string }>('id');

    const pages = hasDestPages
      ? await generateDestinationPages({
          child_name: session.child_name,
          gender: session.gender,
          character_id: session.character_id,
          destination_id: session.destination_id,
        })
      : await generateStoryPages({
          child_name: session.child_name,
          gender: session.gender,
          character_id: session.character_id,
          destination_id: session.destination_id,
          story_template_id: session.story_template_id,
        });

    res.json({ data: { status: session.status, pages }, error: null });
  } catch (err) {
    next(err);
  }
}
