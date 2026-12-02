import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction } from '../../db/pool.js';
import { AppError, sendSuccess } from '../../middleware/errorHandler.js';
import {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
  hashSessionToken,
  requireAuth,
} from '../../middleware/authMiddleware.js';

const router = express.Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(191),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(2).max(160).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

function slugifyOrgName(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

async function createSessionForUser(conn, userId, req) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const userAgent = (req.headers['user-agent'] || '').slice(0, 500);
  const ipAddress = (req.ip || '').slice(0, 64);

  await conn.execute(
    `INSERT INTO sessions (user_id, token_hash, user_agent, ip_address, expires_at)
     VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
    [userId, tokenHash, userAgent, ipAddress]
  );

  return rawToken;
}

router.post('/register', async (req, res, next) => {
  try {
    const payload = registerSchema.parse(req.body);
    const normalizedEmail = payload.email.toLowerCase();

    const existing = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [normalizedEmail]);
    if (existing.length > 0) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(payload.password, 10);
    const orgName = payload.organizationName || `${payload.name}'s Operations`;
    const orgSlug = slugifyOrgName(orgName);

    const result = await withTransaction(async (conn) => {
      const [userRes] = await conn.execute(
        `INSERT INTO users (name, email, password_hash, is_active)
         VALUES (?, ?, ?, 1)`,
        [payload.name, normalizedEmail, passwordHash]
      );
      const userId = userRes.insertId;

      const [orgRes] = await conn.execute(
        `INSERT INTO organizations (name, slug, plan, created_by_user_id)
         VALUES (?, ?, 'FREE', ?)`,
        [orgName, orgSlug, userId]
      );
      const orgId = orgRes.insertId;

      await conn.execute(
        `INSERT INTO organization_members (organization_id, user_id, role)
         VALUES (?, ?, 'OWNER')`,
        [orgId, userId]
      );

      const rawToken = await createSessionForUser(conn, userId, req);

      return {
        rawToken,
        user: {
          id: userId,
          name: payload.name,
          email: normalizedEmail,
          organizationId: orgId,
          orgRole: 'OWNER',
          orgName,
          orgSlug,
          orgPlan: 'FREE',
        },
      };
    });

    res.cookie(SESSION_COOKIE_NAME, result.rawToken, getSessionCookieOptions());
    return sendSuccess(req, res, { user: result.user }, 201);
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const payload = loginSchema.parse(req.body);
    const normalizedEmail = payload.email.toLowerCase();

    const rows = await query(
      `SELECT
        u.id,
        u.name,
        u.email,
        u.password_hash,
        u.is_active,
        om.organization_id,
        om.role AS org_role,
        o.name AS org_name,
        o.slug AS org_slug,
        o.plan AS org_plan
      FROM users u
      INNER JOIN organization_members om ON om.user_id = u.id
      INNER JOIN organizations o ON o.id = om.organization_id
      WHERE u.email = ?
      ORDER BY om.id ASC
      LIMIT 1`,
      [normalizedEmail]
    );

    if (rows.length === 0) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const userRow = rows[0];
    if (!userRow.is_active) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated');
    }

    const passwordValid = await bcrypt.compare(payload.password, userRow.password_hash);
    if (!passwordValid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const rawToken = await withTransaction(async (conn) => {
      return createSessionForUser(conn, userRow.id, req);
    });

    res.cookie(SESSION_COOKIE_NAME, rawToken, getSessionCookieOptions());
    return sendSuccess(req, res, {
      user: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        organizationId: userRow.organization_id,
        orgRole: userRow.org_role,
        orgName: userRow.org_name,
        orgSlug: userRow.org_slug,
        orgPlan: userRow.org_plan,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await query('DELETE FROM sessions WHERE token_hash = ?', [req.sessionTokenHash]);
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    });
    return sendSuccess(req, res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  return sendSuccess(req, res, { user: req.user });
});

export default router;
