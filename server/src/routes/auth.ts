import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config, authRequired } from '../config/env';
import { createSessionToken, verifyPassword, readSession, setSessionCookie, clearSessionCookie } from '../lib/auth';
import { asyncHandler } from '../lib/validate';
import { unauthorized } from '../lib/errors';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in a few minutes.' },
});

authRouter.get('/session', (req, res) => {
  const session = readSession(req);
  res.json({
    authenticated: !authRequired || Boolean(session),
    authRequired,
    expiresAt: session ? new Date(session.exp).toISOString() : null,
  });
});

authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    if (!authRequired) {
      res.json({ authenticated: true, authRequired: false });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const stored = config.authPasswordHash || config.authPassword;

    if (!stored || !verifyPassword(password, stored)) {
      throw unauthorized('Incorrect password');
    }

    const { token, expiresAt } = createSessionToken();
    setSessionCookie(req, res, token);
    res.json({ authenticated: true, authRequired: true, expiresAt });
  }),
);

authRouter.post('/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ authenticated: false });
});
