import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function parseBody<T>(schema: ZodType<T>, data: unknown): T {
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      const path = issue?.path?.length ? `${issue.path.join('.')} : ` : '';
      throw new ApiError(400, 'validation_error', `${path}${issue?.message ?? 'Données invalides'}`);
    }
    throw error;
  }
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message, ...(error.details ?? {}) } });
    return;
  }
  const err = error as any;
  if (err?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: { code: 'file_too_large', message: 'Fichier trop volumineux (max 8 Mo).' } });
    return;
  }
  console.error('[api] erreur inattendue', err);
  res.status(500).json({
    error: { code: 'internal_error', message: 'Une erreur interne est survenue. Veuillez réessayer.' },
  });
}

export function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = raw ? String(raw).split(',')[0].trim() : req.ip || '';
  return ip.replace(/^::ffff:/, '');
}
