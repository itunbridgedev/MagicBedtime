import type { Request, Response, NextFunction } from 'express';
import db from '../../config/database';
import type { CreateStoryTemplateInput, UpdateStoryTemplateInput } from '@magic-bedtime/shared';

export async function listTemplates(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templates = await db('story_templates').orderBy('created_at', 'asc').select('*');
    res.json({ data: templates, error: null });
  } catch (err) {
    next(err);
  }
}

export async function createTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as CreateStoryTemplateInput;
    const [template] = await db('story_templates')
      .insert({ title: body.title, is_active: body.is_active ?? true })
      .returning('*');
    res.status(201).json({ data: template, error: null });
  } catch (err) {
    next(err);
  }
}

export async function getTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const template = await db('story_templates').where({ id: req.params.id }).first();
    if (!template) {
      res.status(404).json({ data: null, error: { message: 'Template not found', code: 'NOT_FOUND' } });
      return;
    }
    const pages = await db('story_pages')
      .where({ story_template_id: template.id })
      .orderBy('page_number', 'asc')
      .select('*');
    res.json({ data: { ...template, pages }, error: null });
  } catch (err) {
    next(err);
  }
}

export async function updateTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as UpdateStoryTemplateInput;
    const update: Record<string, unknown> = {};
    if (body.title !== undefined) update.title = body.title;
    if (body.is_active !== undefined) update.is_active = body.is_active;
    update.updated_at = new Date().toISOString();

    const [template] = await db('story_templates')
      .where({ id: req.params.id })
      .update(update)
      .returning('*');

    if (!template) {
      res.status(404).json({ data: null, error: { message: 'Template not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: template, error: null });
  } catch (err) {
    next(err);
  }
}

export async function deleteTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const deleted = await db('story_templates').where({ id: req.params.id }).delete();
    if (!deleted) {
      res.status(404).json({ data: null, error: { message: 'Template not found', code: 'NOT_FOUND' } });
      return;
    }
    res.json({ data: { deleted: true }, error: null });
  } catch (err) {
    next(err);
  }
}
