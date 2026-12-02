import crypto from 'crypto';
import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

export const SESSION_COOKIE_NAME = 'opspulse_session';

export function hashSessionToken(rawToken) {
  return crypto
    .createHash('sha256')
    .update(`${rawToken}:${env.SESSION_SECRET}`)
    .digest('hex');
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  };
}

export async function requireAuth(req, _res, next) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const tokenHash = hashSessionToken(rawToken);
    const rows = await query(
      `SELECT
        s.id AS session_id,
        u.id AS user_id,
        u.name AS user_name,
        u.email AS user_email,
        u.is_active AS is_active,
        om.organization_id AS organization_id,
        om.role AS org_role,
        o.name AS org_name,
        o.slug AS org_slug,
        o.plan AS org_plan
      FROM sessions s
      INNER JOIN users u ON u.id = s.user_id
      INNER JOIN organization_members om ON om.user_id = u.id
      INNER JOIN organizations o ON o.id = om.organization_id
      WHERE s.token_hash = ?
        AND s.expires_at > NOW()
        AND u.is_active = 1
      ORDER BY om.id ASC
      LIMIT 1`,
      [tokenHash]
    );

    if (rows.length === 0) {
      throw new AppError(401, 'SESSION_EXPIRED', 'Session is invalid or expired');
    }

    const row = rows[0];
    req.user = {
      id: row.user_id,
      name: row.user_name,
      email: row.user_email,
      organizationId: row.organization_id,
      orgRole: row.org_role,
      orgName: row.org_name,
      orgSlug: row.org_slug,
      orgPlan: row.org_plan,
    };
    req.sessionTokenHash = tokenHash;

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(allowedRoles = []) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.orgRole)) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          `Role ${req.user.orgRole} does not have permission for this action`,
          { requiredRoles: allowedRoles }
        )
      );
    }
    return next();
  };
}
