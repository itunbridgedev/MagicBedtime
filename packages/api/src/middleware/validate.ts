import type { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';

type RequestTarget = 'body' | 'query' | 'params';

export function validate<T>(
  schema: ZodSchema<T>,
  target: RequestTarget = 'body'
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[target]);

    if (!result.success) {
      res.status(400).json({
        data: null,
        error: {
          message: 'Validation error',
          code: 'VALIDATION_ERROR',
          details: (result.error as ZodError).errors.map((e) => ({
            path: e.path.join('.'),
            message: e.message,
          })),
        },
      });
      return;
    }

    // Attach the parsed (coerced) data back to the request
    (req as Request & Record<string, unknown>)[target] = result.data;
    next();
  };
}
