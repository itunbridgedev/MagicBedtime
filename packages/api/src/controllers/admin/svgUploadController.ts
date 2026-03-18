import type { Request, Response, NextFunction } from 'express';
import { getPublicUrl, filenameFromPath } from '../../services/storageService';

export async function uploadSvg(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.file) {
      res.status(400).json({ data: null, error: { message: 'No SVG file provided', code: 'NO_FILE' } });
      return;
    }
    const url = getPublicUrl(filenameFromPath(req.file.path));
    res.status(201).json({ data: { url }, error: null });
  } catch (err) {
    next(err);
  }
}
