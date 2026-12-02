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

/**
 * Pure account-type isolation guard used by middleware and unit tests.
 */
export function assertAccountTypeAllowed(user, expectedType) {
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (user.accountType !== expectedType) {
    throw new AppError(
      403,
      'FORBIDDEN_ACCOUNT_TYPE',
      `This endpoint requires a ${expectedType} account (current: ${user.accountType}).`
    );
  }
}

export async function requireAuth(req, _res, next) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const tokenHash = hashSessionToken(rawToken);
    const userRows = await query(
      `SELECT
        s.id AS session_id,
        u.id AS user_id,
        u.name AS user_name,
        u.email AS user_email,
        u.account_type AS account_type,
        u.gamer_username AS gamer_username,
        u.avatar_url AS avatar_url,
        u.bio AS bio,
        u.country AS country,
        u.is_public_profile AS is_public_profile,
        u.is_active AS is_active
      FROM sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
        AND s.expires_at > NOW()
        AND u.is_active = 1
      LIMIT 1`,
      [tokenHash]
    );

    if (userRows.length === 0) {
      throw new AppError(401, 'SESSION_EXPIRED', 'Session is invalid or expired');
    }

    const u = userRows[0];

    if (u.account_type === 'GAMER') {
      req.user = {
        id: u.user_id,
        name: u.user_name,
        email: u.user_email,
        accountType: 'GAMER',
        gamerUsername: u.gamer_username,
        avatarUrl: u.avatar_url,
        bio: u.bio,
        country: u.country,
        isPublicProfile: Boolean(u.is_public_profile),
      };
      req.sessionTokenHash = tokenHash;
      return next();
    }

    const orgRows = await query(
      `SELECT
        om.organization_id AS organization_id,
        om.role AS org_role,
        o.name AS org_name,
        o.slug AS org_slug,
        o.plan AS org_plan
      FROM organization_members om
      INNER JOIN organizations o ON o.id = om.organization_id
      WHERE om.user_id = ?
      ORDER BY om.id ASC
      LIMIT 1`,
      [u.user_id]
    );

    if (orgRows.length === 0) {
      throw new AppError(403, 'NO_ORGANIZATION', 'Organizer account is not attached to any organization');
    }

    const org = orgRows[0];
    req.user = {
      id: u.user_id,
      name: u.user_name,
      email: u.user_email,
      accountType: 'ORGANIZER',
      organizationId: org.organization_id,
      orgRole: org.org_role,
      orgName: org.org_name,
      orgSlug: org.org_slug,
      orgPlan: org.org_plan,
    };
    req.sessionTokenHash = tokenHash;

    next();
  } catch (err) {
    next(err);
  }
}

export function requireOrganizer(req, _res, next) {
  try {
    assertAccountTypeAllowed(req.user, 'ORGANIZER');
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireGamer(req, _res, next) {
  try {
    assertAccountTypeAllowed(req.user, 'GAMER');
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireRole(allowedRoles = []) {
  return (req, _res, next) => {
    try {
      assertAccountTypeAllowed(req.user, 'ORGANIZER');
      if (!allowedRoles.includes(req.user.orgRole)) {
        throw new AppError(
          403,
          'FORBIDDEN',
          `Role ${req.user.orgRole} does not have permission for this action`,
          { requiredRoles: allowedRoles }
        );
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
