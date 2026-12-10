import type { NextFunction, Request, Response } from 'express';
import { isAuthenticated } from '../lib/auth';

/** Rejects unauthenticated API requests when authentication is configured. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (isAuthenticated(req)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Authentication required' });
}
