import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { AuthTokenPayload } from '@magic-bedtime/shared';

declare global {
  namespace Express {
    interface Request {
      admin?: AuthTokenPayload;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      data: null,
      error: { message: 'Missing or invalid Authorization header', code: 'UNAUTHORIZED' },
    });
    return;
  }

  const token = authHeader.slice(7);
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    res.status(500).json({
      data: null,
      error: { message: 'Server misconfiguration: JWT_SECRET not set', code: 'SERVER_ERROR' },
    });
    return;
  }

  try {
    const payload = jwt.verify(token, secret) as AuthTokenPayload;
    req.admin = payload;
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        data: null,
        error: { message: 'Token has expired', code: 'TOKEN_EXPIRED' },
      });
      return;
    }
    res.status(401).json({
      data: null,
      error: { message: 'Invalid token', code: 'INVALID_TOKEN' },
    });
  }
}
