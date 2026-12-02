import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertAccountTypeAllowed } from '../middleware/authMiddleware.js';
import { allocateTeamsFillFirst } from '../modules/groups/groups.service.js';
import { createTournamentSchema } from '../modules/tournaments/tournaments.service.js';
import { PAYMENT_STATES } from '../modules/payments/payments.service.js';

describe('Phase 1 — EvoQ Account Isolation, Group Fill-First & Payment States', () => {
  it('enforces strict GAMER vs ORGANIZER account isolation', () => {
    const gamer = { id: 1, accountType: 'GAMER' };
    const organizer = { id: 2, accountType: 'ORGANIZER' };

    assert.doesNotThrow(() => assertAccountTypeAllowed(gamer, 'GAMER'));
    assert.doesNotThrow(() => assertAccountTypeAllowed(organizer, 'ORGANIZER'));

    assert.throws(
      () => assertAccountTypeAllowed(gamer, 'ORGANIZER'),
      (err) => err.code === 'FORBIDDEN_ACCOUNT_TYPE' && err.statusCode === 403
    );

    assert.throws(
      () => assertAccountTypeAllowed(organizer, 'GAMER'),
      (err) => err.code === 'FORBIDDEN_ACCOUNT_TYPE' && err.statusCode === 403
    );
  });

  it('fills current group before creating/filling next group (12-team group model)', () => {
    // 2 teams should stay in 1 group when groupSize=12
    const twoTeams = [
      { id: 1, name: 'Team 1', seed_number: 1 },
      { id: 2, name: 'Team 2', seed_number: 2 },
    ];
    const oneGroup = allocateTeamsFillFirst(twoTeams, 12);
    assert.equal(oneGroup.length, 1);
    assert.equal(oneGroup[0].teams.length, 2);

    // 13 teams should fill Group A to 12 and put 1 in Group B
    const thirteenTeams = Array.from({ length: 13 }, (_, i) => ({
      id: i + 1,
      name: `Team ${i + 1}`,
      seed_number: i + 1,
    }));
    const twoGroups = allocateTeamsFillFirst(thirteenTeams, 12);
    assert.equal(twoGroups.length, 2);
    assert.equal(twoGroups[0].teams.length, 12);
    assert.equal(twoGroups[1].teams.length, 1);
  });

  it('blocks 1v1 tournament creation and defines required QR payment states', () => {
    const invalid1v1 = createTournamentSchema.safeParse({
      name: 'Invalid Solo',
      team_size: 1,
    });
    assert.equal(invalid1v1.success, false);

    const validSquad = createTournamentSchema.safeParse({
      name: 'EvoQ BGMI 12-Team Cup',
      max_teams: 12,
      team_size: 4,
      group_size: 12,
    });
    assert.equal(validSquad.success, true);

    for (const state of [
      'PAYMENT_PENDING',
      'PAYMENT_SUBMITTED',
      'PAYMENT_VERIFICATION_PENDING',
      'PAID',
      'PAYMENT_FAILED',
      'REFUNDED',
    ]) {
      assert.ok(PAYMENT_STATES.includes(state));
    }
  });
});
