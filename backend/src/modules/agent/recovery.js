import { query } from '../../db/pool.js';
import { distributeTeamsBalanced } from '../groups/groups.service.js';

export function classifyError(error) {
  const code = String(error?.code || '').toUpperCase();
  const status = Number(error?.statusCode || 500);

  if (
    code.includes('ECONNRESET') ||
    code.includes('ETIMEDOUT') ||
    code.includes('PROTOCOL_CONNECTION_LOST') ||
    code.includes('ER_LOCK_DEADLOCK') ||
    status === 503 ||
    status === 429
  ) {
    return 'RETRYABLE';
  }
  if (status === 400 || code.startsWith('INVALID_') || code.startsWith('VALIDATION_')) {
    return 'VALIDATION';
  }
  if (status === 409 || code.includes('CONFLICT') || code.includes('ALREADY_')) {
    return 'CONFLICT';
  }
  if (status === 401 || status === 403 || code === 'UNREGISTERED_TOOL') {
    return 'PERMISSION';
  }
  return 'UNKNOWN';
}

/**
 * Pure deterministic calculator for withdrawal recovery proposals.
 * Computes eligible waitlist promotions and balanced group reallocation without duplicate slots.
 */
export function computeWithdrawalRecoveryDiff({
  activeTeams = [],
  withdrawnTeams = [],
  waitlistedRegistrations = [],
  groupSize = 16,
  maxTeams = 48,
}) {
  const openSlots = Math.max(0, maxTeams - activeTeams.length);
  const promotedCandidates = waitlistedRegistrations.slice(0, openSlots);

  const projectedActiveTeams = [
    ...activeTeams,
    ...promotedCandidates.map((reg, idx) => ({
      id: `waitlist-${reg.id}`,
      registration_id: reg.id,
      name: reg.team_name,
      tag: reg.team_tag,
      seed_number: activeTeams.length + idx + 1,
    })),
  ];

  const rebalancedGroups =
    projectedActiveTeams.length > 0
      ? distributeTeamsBalanced(projectedActiveTeams, groupSize)
      : [];

  return {
    withdrawnCount: withdrawnTeams.length,
    openSlots,
    promoteRegistrationIds: promotedCandidates.map((r) => r.id),
    promotedTeams: promotedCandidates.map((r) => ({
      registrationId: r.id,
      teamName: r.team_name,
      teamTag: r.team_tag,
      waitlistPosition: r.waitlist_position,
    })),
    projectedActiveCount: projectedActiveTeams.length,
    projectedGroupSummary: rebalancedGroups.map((g) => ({
      groupName: g.name,
      teamCount: g.teams.length,
      capacity: g.capacity,
    })),
  };
}

export async function buildWithdrawalRecoveryProposal(tournamentId, groupSize = 16) {
  const [tournament] = await query(`SELECT id, max_teams FROM tournaments WHERE id = ? LIMIT 1`, [
    tournamentId,
  ]);

  const activeTeams = await query(
    `SELECT id, name, tag, seed_number FROM teams WHERE tournament_id = ? AND status = 'ACTIVE'`,
    [tournamentId]
  );
  const withdrawnTeams = await query(
    `SELECT id, name, tag FROM teams WHERE tournament_id = ? AND status = 'WITHDRAWN'`,
    [tournamentId]
  );
  const waitlistedRegistrations = await query(
    `SELECT id, team_name, team_tag, waitlist_position
     FROM registrations
     WHERE tournament_id = ? AND status = 'WAITLISTED'
     ORDER BY waitlist_position ASC, id ASC`,
    [tournamentId]
  );

  return computeWithdrawalRecoveryDiff({
    activeTeams,
    withdrawnTeams,
    waitlistedRegistrations,
    groupSize,
    maxTeams: Number(tournament?.max_teams || 48),
  });
}
