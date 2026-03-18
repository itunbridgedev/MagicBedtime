import type { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../../config/database';
import type { LoginInput } from '@magic-bedtime/shared';

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email, password } = req.body as LoginInput;

    const admin = await db('admin_users').where({ email }).first();

    if (!admin) {
      res.status(401).json({
        data: null,
        error: { message: 'Invalid email or password', code: 'INVALID_CREDENTIALS' },
      });
      return;
    }

    const passwordMatch = await bcrypt.compare(password, admin.password_hash);

    if (!passwordMatch) {
      res.status(401).json({
        data: null,
        error: { message: 'Invalid email or password', code: 'INVALID_CREDENTIALS' },
      });
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
    const token = jwt.sign(
      { sub: admin.id, email: admin.email },
      secret,
      { expiresIn }
    );

    res.json({
      data: {
        token,
        admin: {
          id: admin.id,
          email: admin.email,
          created_at: admin.created_at,
        },
      },
      error: null,
    });
  } catch (err) {
    next(err);
  }
}

export async function me(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const adminPayload = req.admin;
    if (!adminPayload) {
      res.status(401).json({
        data: null,
        error: { message: 'Unauthorized', code: 'UNAUTHORIZED' },
      });
      return;
    }

    const admin = await db('admin_users')
      .where({ id: adminPayload.sub })
      .select('id', 'email', 'created_at')
      .first();

    if (!admin) {
      res.status(404).json({
        data: null,
        error: { message: 'Admin user not found', code: 'NOT_FOUND' },
      });
      return;
    }

    res.json({ data: admin, error: null });
  } catch (err) {
    next(err);
  }
}
