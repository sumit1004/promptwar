import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { executeTool, listTools } from '../modules/agent/toolRegistry.js';
import { requiresHumanApproval } from '../modules/agent/policies/approvalPolicy.js';
import { computeWithdrawalRecoveryDiff } from '../modules/agent/recovery.js';
import { detectResultAnomaliesPure } from '../modules/agent/tools/operationsTools.js';

describe('Phase 3 — Bounded Tool Registry, Approval Policy, Recovery & Anomaly Detection', () => {
  it('registers all allowlisted tools (including original 16) and blocks unregistered tools or invalid Zod args', async () => {
    const tools = listTools();
    assert.ok(tools.length >= 16);

    await assert.rejects(
      () => executeTool('drop_database_table', {}, { organizationId: 1 }),
      (err) => err.code === 'UNREGISTERED_TOOL' && err.statusCode === 403
    );

    await assert.rejects(
      () => executeTool('get_tournament_context', { tournamentId: 'not-a-number' }, { organizationId: 1 }),
      (err) => err.code === 'INVALID_TOOL_ARGS' && err.statusCode === 400
    );
  });

  it('enforces approvalPolicy for critical tools and published/live schedule mutations', () => {
    assert.equal(requiresHumanApproval('publish_leaderboard', {}, { tournament: { status: 'DRAFT' } }), true);
    assert.equal(requiresHumanApproval('send_announcement', {}, { tournament: { status: 'DRAFT' } }), true);
    assert.equal(requiresHumanApproval('complete_tournament', {}, { tournament: { status: 'LIVE' } }), true);

    assert.equal(requiresHumanApproval('create_groups', {}, { tournament: { status: 'REGISTRATION_CLOSED' } }), false);
    assert.equal(requiresHumanApproval('create_groups', {}, { tournament: { status: 'PUBLISHED' } }), true);
    assert.equal(requiresHumanApproval('generate_schedule', {}, { tournament: { status: 'READY' } }), true);
    assert.equal(requiresHumanApproval('propose_schedule_change', {}, { tournament: { status: 'LIVE' } }), true);

    assert.equal(requiresHumanApproval('get_tournament_context', {}, { tournament: { status: 'LIVE' } }), false);
    assert.equal(requiresHumanApproval('prepare_leaderboard', {}, { tournament: { status: 'LIVE' } }), false);
  });

  it('computes balanced withdrawal recovery proposal without duplicate slots or over-capacity', () => {
    const activeTeams = Array.from({ length: 45 }, (_, i) => ({
      id: i + 1,
      name: `Active ${i + 1}`,
      tag: `A${i + 1}`,
      seed_number: i + 1,
    }));
    const withdrawnTeams = [
      { id: 46, name: 'Withdrawn 1' },
      { id: 47, name: 'Withdrawn 2' },
      { id: 48, name: 'Withdrawn 3' },
    ];
    const waitlistedRegistrations = [
      { id: 101, team_name: 'Velox Rising', team_tag: 'VLX', waitlist_position: 1 },
      { id: 102, team_name: 'Cyber Ninjas', team_tag: 'CYN', waitlist_position: 2 },
      { id: 103, team_name: 'Aegis United', team_tag: 'AEG', waitlist_position: 3 },
      { id: 104, team_name: 'Reserve Four', team_tag: 'RES', waitlist_position: 4 },
    ];

    const diff = computeWithdrawalRecoveryDiff({
      activeTeams,
      withdrawnTeams,
      waitlistedRegistrations,
      groupSize: 16,
      maxTeams: 48,
    });

    assert.equal(diff.withdrawnCount, 3);
    assert.equal(diff.openSlots, 3);
    assert.deepEqual(diff.promoteRegistrationIds, [101, 102, 103]);
    assert.equal(diff.projectedActiveCount, 48);
    assert.equal(diff.projectedGroupSummary.length, 3);
    for (const grp of diff.projectedGroupSummary) {
      assert.equal(grp.teamCount, 16);
      assert.ok(grp.teamCount <= grp.capacity);
    }
  });

  it('detect_result_anomalies flags confidence < 0.85, duplicate placements, and unregistered player IDs', () => {
    const registeredInGameIds = new Set(['bgmi101', 'bgmi102']);
    const parsedEntries = [
      { raw_team_name: 'Team A', placement: 1, kills: 10, detected_players: ['BGMI101'], confidence: 0.96 },
      { raw_team_name: 'Team B', placement: 1, kills: 8, detected_players: ['BGMI102'], confidence: 0.68 },
      { raw_team_name: 'Team C', placement: 3, kills: 5, detected_players: ['BGMI_UNREG_999'], confidence: 0.92 },
    ];

    const audit = detectResultAnomaliesPure(parsedEntries, { registeredInGameIds });

    assert.equal(audit.hasAnomalies, true);
    const codes = audit.anomalies.map((a) => a.code);
    assert.ok(codes.includes('DUPLICATE_PLACEMENT'));
    assert.ok(codes.includes('LOW_CONFIDENCE'));
    assert.ok(codes.includes('UNREGISTERED_PLAYER_ID'));
  });
});
