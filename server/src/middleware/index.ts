import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  if (req.path === '/health') {
    next();
    return;
  }
  const started = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - started;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
  });
  next();
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.message, details: error.details });
    return;
  }

  const anyError = error as { statusCode?: number; message?: string; code?: number; name?: string };

  if (anyError?.name === 'ValidationError') {
    res.status(400).json({ error: anyError.message ?? 'Validation failed' });
    return;
  }

  if (anyError?.code === 11000) {
    res.status(409).json({ error: 'A record with that identifier already exists' });
    return;
  }

  console.error('[api] unhandled error', error);
  res.status(anyError?.statusCode ?? 500).json({
    error: anyError?.message ?? 'Unexpected server error',
  });
}
