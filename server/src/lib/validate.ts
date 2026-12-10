import type { NextFunction, Request, RequestHandler, Response } from 'express';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function requireString(value: unknown, field: string, { max = 500 } = {}): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw Object.assign(new Error(`${field} is required`), { statusCode: 400 });
  }
  if (value.length > max) {
    throw Object.assign(new Error(`${field} must be ${max} characters or fewer`), { statusCode: 400 });
  }
  return value.trim();
}

export function optionalString(value: unknown, { max = 500 } = {}): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return undefined;
  return value.slice(0, max);
}

export function numberValue(value: unknown, field: string, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    throw Object.assign(new Error(`${field} must be a number`), { statusCode: 400 });
  }
  if (parsed < min || parsed > max) {
    throw Object.assign(new Error(`${field} must be between ${min} and ${max}`), { statusCode: 400 });
  }
  return parsed;
}

export function enumValue<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  field: string,
  fallback?: T[number],
): T[number] {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) {
    return fallback;
  }
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw Object.assign(new Error(`${field} must be one of: ${allowed.join(', ')}`), { statusCode: 400 });
  }
  return value as T[number];
}

export function arrayOfStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}
