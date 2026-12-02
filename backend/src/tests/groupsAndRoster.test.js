import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateRegistrationRowsPure } from '../modules/registrations/registrations.service.js';
import { distributeTeamsBalanced } from '../modules/groups/groups.service.js';

function makeValidRow(idx, overrides = {}) {
  const tag = `T${idx}`;
  return {
    team_name: `Team ${idx}`,
    team_tag: tag,
    captain_name: `Captain ${idx}`,
    captain_email: `cap${idx}@opspulse.ai`,
    players: [
      { in_game_name: `${tag}_P1`, in_game_id: `BGMI${idx}01`, role: 'MAIN', is_captain: true },
      { in_game_name: `${tag}_P2`, in_game_id: `BGMI${idx}02`, role: 'MAIN', is_captain: false },
      { in_game_name: `${tag}_P3`, in_game_id: `BGMI${idx}03`, role: 'MAIN', is_captain: false },
      { in_game_name: `${tag}_P4`, in_game_id: `BGMI${idx}04`, role: 'MAIN', is_captain: false },
    ],
    ...overrides,
  };
}

describe('Roster Validation & Balanced Group Allocation', () => {
  it('rejects duplicate in_game_id within batch and against existing players', () => {
    const existingIds = new Set(['BGMI9999']);
    const existingNames = new Set(['Existing Squad']);

    const rows = [
      makeValidRow(1),
      // Duplicate in_game_id against existing tournament player
      makeValidRow(2, {
        players: [
          { in_game_name: 'T2_P1', in_game_id: 'BGMI9999', role: 'MAIN', is_captain: true },
          { in_game_name: 'T2_P2', in_game_id: 'BGMI202', role: 'MAIN', is_captain: false },
          { in_game_name: 'T2_P3', in_game_id: 'BGMI203', role: 'MAIN', is_captain: false },
          { in_game_name: 'T2_P4', in_game_id: 'BGMI204', role: 'MAIN', is_captain: false },
        ],
      }),
      // Duplicate in_game_id against Row 1 in the same batch
      makeValidRow(3, {
        players: [
          { in_game_name: 'T3_P1', in_game_id: 'BGMI101', role: 'MAIN', is_captain: true },
          { in_game_name: 'T3_P2', in_game_id: 'BGMI302', role: 'MAIN', is_captain: false },
          { in_game_name: 'T3_P3', in_game_id: 'BGMI303', role: 'MAIN', is_captain: false },
          { in_game_name: 'T3_P4', in_game_id: 'BGMI304', role: 'MAIN', is_captain: false },
        ],
      }),
      // Duplicate existing team name
      makeValidRow(4, { team_name: 'Existing Squad' }),
    ];

    const result = validateRegistrationRowsPure(
      rows,
      { teamSize: 4, maxSubstitutes: 1 },
      { existingTeamNames: existingNames, existingInGameIds: existingIds }
    );

    assert.equal(result.summary.validCount, 1);
    assert.equal(result.summary.invalidCount, 3);
    assert.equal(result.invalidRows[0].validation_errors[0].code, 'DUPLICATE_IN_GAME_ID');
    assert.equal(result.invalidRows[1].validation_errors[0].code, 'DUPLICATE_IN_GAME_ID');
    assert.equal(result.invalidRows[2].validation_errors[0].code, 'DUPLICATE_TEAM_NAME');
  });

  it('rejects incomplete squad size and excess substitutes', () => {
    const incompleteRow = makeValidRow(10, {
      players: [
        { in_game_name: 'T10_P1', in_game_id: 'BGMI1001', role: 'MAIN', is_captain: true },
        { in_game_name: 'T10_P2', in_game_id: 'BGMI1002', role: 'MAIN', is_captain: false },
      ],
    });

    const tooManySubsRow = makeValidRow(11, {
      players: [
        ...makeValidRow(11).players,
        { in_game_name: 'T11_S1', in_game_id: 'BGMI1105', role: 'SUBSTITUTE', is_captain: false },
        { in_game_name: 'T11_S2', in_game_id: 'BGMI1106', role: 'SUBSTITUTE', is_captain: false },
      ],
    });

    const result = validateRegistrationRowsPure(
      [incompleteRow, tooManySubsRow],
      { teamSize: 4, maxSubstitutes: 1 }
    );

    assert.equal(result.summary.validCount, 0);
    assert.equal(result.summary.invalidCount, 2);
    assert.equal(result.invalidRows[0].validation_errors[0].code, 'INVALID_SQUAD_SIZE');
    assert.equal(result.invalidRows[1].validation_errors[0].code, 'TOO_MANY_SUBSTITUTES');
  });

  it('distributes 48 active teams into 3 balanced groups of 16 with zero duplicates or over-capacity', () => {
    const teams = Array.from({ length: 48 }, (_, i) => ({
      id: i + 1,
      name: `Team ${i + 1}`,
      tag: `T${i + 1}`,
      seed_number: i + 1,
    }));

    const groups = distributeTeamsBalanced(teams, 16);

    assert.equal(groups.length, 3);
    assert.deepEqual(
      groups.map((g) => g.name),
      ['Group A', 'Group B', 'Group C']
    );

    const assignedTeamIds = new Set();
    for (const grp of groups) {
      assert.equal(grp.teams.length, 16);
      assert.ok(grp.teams.length <= grp.capacity);
      for (const item of grp.teams) {
        assignedTeamIds.add(item.team.id);
      }
    }

    assert.equal(assignedTeamIds.size, 48);
  });

  it('balances uneven team counts (35 teams, groupSize 16) without exceeding capacity', () => {
    const teams = Array.from({ length: 35 }, (_, i) => ({
      id: i + 1,
      name: `Team ${i + 1}`,
      seed_number: i + 1,
    }));

    const groups = distributeTeamsBalanced(teams, 16);

    assert.equal(groups.length, 3);
    const counts = groups.map((g) => g.teams.length);
    assert.equal(counts.reduce((a, b) => a + b, 0), 35);
    assert.ok(counts.every((c) => c <= 16));
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
  });
});
