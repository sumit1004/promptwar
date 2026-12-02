import { query } from '../../db/pool.js';
import { detectScheduleConflicts } from '../scheduling/scheduling.service.js';

/**
 * Deterministic post-step and end-state invariant checks.
 */
export async function verifyTournamentInvariants(tournamentId, toolName = null) {
  const checks = [];
  const violations = [];

  if (!tournamentId) {
    return { passed: true, checks, violations };
  }

  // 1. Group allocation invariants (no duplicate team in a round, no group over capacity)
  if (!toolName || ['create_groups', 'propose_schedule_change'].includes(toolName)) {
    const dupAssignments = await query(
      `SELECT round_id, team_id, COUNT(*) AS cnt
       FROM group_teams gt
       INNER JOIN \`groups\` g ON g.id = gt.group_id
       WHERE g.tournament_id = ?
       GROUP BY round_id, team_id
       HAVING cnt > 1`,
      [tournamentId]
    );

    const overCapacity = await query(
      `SELECT g.id, g.name, g.capacity, COUNT(gt.id) AS assigned_count
       FROM \`groups\` g
       LEFT JOIN group_teams gt ON gt.group_id = g.id
       WHERE g.tournament_id = ?
       GROUP BY g.id, g.name, g.capacity
       HAVING assigned_count > g.capacity`,
      [tournamentId]
    );

    const groupOk = dupAssignments.length === 0 && overCapacity.length === 0;
    checks.push({ name: 'GROUP_ALLOCATION_INVARIANT', passed: groupOk });
    if (!groupOk) {
      violations.push({
        code: 'GROUP_INVARIANT_VIOLATION',
        dupAssignments,
        overCapacity,
      });
    }
  }

  // 2. Schedule conflict invariant
  if (!toolName || ['generate_schedule', 'propose_schedule_change'].includes(toolName)) {
    const conflicts = await detectScheduleConflicts(tournamentId);
    const scheduleOk = !conflicts.hasConflicts;
    checks.push({ name: 'SCHEDULE_CONFLICT_INVARIANT', passed: scheduleOk });
    if (!scheduleOk) {
      violations.push({
        code: 'SCHEDULE_CONFLICT_VIOLATION',
        conflicts,
      });
    }
  }

  // 3. Registration reconciliation invariant
  if (!toolName || ['import_registrations', 'validate_registrations'].includes(toolName)) {
    const [imp] = await query(
      `SELECT total_rows, accepted_rows, waitlisted_rows, rejected_rows
       FROM registration_imports
       WHERE tournament_id = ?
       ORDER BY id DESC
       LIMIT 1`,
      [tournamentId]
    );
    if (imp) {
      const sum =
        Number(imp.accepted_rows) + Number(imp.waitlisted_rows) + Number(imp.rejected_rows);
      const regOk = sum <= Number(imp.total_rows);
      checks.push({ name: 'REGISTRATION_RECONCILIATION_INVARIANT', passed: regOk });
      if (!regOk) {
        violations.push({
          code: 'REGISTRATION_COUNT_MISMATCH',
          importRecord: imp,
        });
      }
    }
  }

  return {
    passed: violations.length === 0,
    checks,
    violations,
  };
}
