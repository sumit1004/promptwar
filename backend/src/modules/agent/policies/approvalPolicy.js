const ALWAYS_APPROVAL_TOOLS = new Set([
  'publish_tournament',
  'publish_leaderboard',
  'send_announcement',
  'complete_tournament',
  'verify_payment',
  'resolve_dispute_case',
]);

const CONDITIONAL_LIVE_TOOLS = new Set([
  'create_groups',
  'generate_schedule',
  'propose_schedule_change',
  'qualify_next_round',
]);

const GATED_TOURNAMENT_STATUSES = new Set(['PUBLISHED', 'READY', 'LIVE']);

/**
 * Determines whether a tool invocation must pause for human-in-the-loop approval.
 */
export function requiresHumanApproval(toolName, args = {}, tournamentContext = null) {
  if (ALWAYS_APPROVAL_TOOLS.has(toolName)) {
    return true;
  }

  if (args && args.forceApproval === true) {
    return true;
  }

  if (CONDITIONAL_LIVE_TOOLS.has(toolName)) {
    const status = String(
      tournamentContext?.tournament?.status || tournamentContext?.status || ''
    ).toUpperCase();
    if (GATED_TOURNAMENT_STATUSES.has(status)) {
      return true;
    }
  }

  return false;
}
