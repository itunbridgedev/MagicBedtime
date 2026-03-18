import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
}

export function errorHandler(
  err: AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Zod validation errors
  if (err instanceof ZodError) {
    res.status(400).json({
      data: null,
      error: {
        message: 'Validation error',
        code: 'VALIDATION_ERROR',
        details: err.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        })),
      },
    });
    return;
  }

  // Multer errors
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'File size exceeds the 10 MB limit'
        : `Upload error: ${err.message}`;
    res.status(400).json({
      data: null,
      error: { message, code: 'UPLOAD_ERROR' },
    });
    return;
  }

  // File type rejection from fileFilter
  if (err.message?.startsWith('Unsupported file type')) {
    res.status(400).json({
      data: null,
      error: { message: err.message, code: 'UNSUPPORTED_FILE_TYPE' },
    });
    return;
  }

  const statusCode = err.statusCode ?? 500;
  const message =
    statusCode === 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message || 'Internal server error';

  if (statusCode === 500) {
    console.error('[ErrorHandler]', err);
  }

  res.status(statusCode).json({
    data: null,
    error: { message, code: err.code || 'INTERNAL_ERROR' },
  });
}
