export class AppError extends Error {
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function badRequest(message: string, details?: unknown): AppError {
  return new AppError(400, message, details);
}

export function notFound(message = 'Resource not found'): AppError {
  return new AppError(404, message);
}

export function unauthorized(message = 'Authentication required'): AppError {
  return new AppError(401, message);
}

export function conflict(message = 'This record was changed elsewhere', details?: unknown): AppError {
  return new AppError(409, message, details);
}

export function badGateway(message = 'Upstream service failed'): AppError {
  return new AppError(502, message);
}
