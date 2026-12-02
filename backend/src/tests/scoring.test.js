import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateAndSortStandings,
  calculateMatchScores,
} from '../modules/scoring/scoring.service.js';

describe('Scoring Service — Deterministic Match & Standings Math', () => {
  const ruleVersion = {
    points_per_kill: 1,
    placement_points_json: {
      1: 10,
      2: 6,
      3: 5,
      4: 4,
      5: 3,
      6: 2,
      7: 1,
      8: 1,
    },
    tiebreaker_order_json: ['total_points', 'placement_points', 'total_kills', 'best_single_match'],
  };

  it('calculates placement points, kill points, penalties, and bonuses deterministically', () => {
    const entries = [
      { team_id: 1, team_name: 'Soul Reapers', placement: 1, kills: 12, penalty_points: 0, bonus_points: 0 },
      { team_id: 2, team_name: 'GodLike Campus', placement: 2, kills: 8, penalty_points: 2, bonus_points: 0 },
      { team_id: 3, team_name: 'Entity Alpha', placement: 11, kills: -3, penalty_points: 0, bonus_points: 1 },
    ];

    const scores = calculateMatchScores(101, entries, ruleVersion);

    assert.equal(scores.length, 3);

    // Team 1: 10 placement + 12 kills = 22
    assert.equal(scores[0].placement_points, 10);
    assert.equal(scores[0].kill_points, 12);
    assert.equal(scores[0].total_points, 22);

    // Team 2: 6 placement + 8 kills - 2 penalty = 12
    assert.equal(scores[1].placement_points, 6);
    assert.equal(scores[1].kill_points, 8);
    assert.equal(scores[1].penalty_points, 2);
    assert.equal(scores[1].total_points, 12);

    // Team 3: 0 placement + 0 kills (clamped from -3) + 1 bonus = 1
    assert.equal(scores[2].placement_points, 0);
    assert.equal(scores[2].kill_points, 0);
    assert.equal(scores[2].bonus_points, 1);
    assert.equal(scores[2].total_points, 1);
  });

  it('supports scoring_json shape with custom kill_multiplier', () => {
    const customRule = {
      scoring_json: {
        kill_multiplier: 2,
        placement_points: { 1: 15, 2: 10 },
      },
    };
    const scores = calculateMatchScores(
      202,
      [{ team_id: 10, placement: 1, kills: 5 }],
      customRule
    );

    assert.equal(scores[0].placement_points, 15);
    assert.equal(scores[0].kill_points, 10);
    assert.equal(scores[0].total_points, 25);
  });

  it('sorts standings using multi-level tie-breakers (total_points -> placement_points -> total_kills -> best_single_match)', () => {
    const scoreEntries = [
      // Team A: total=20, placement=10, kills=10, best=12 (12 + 8)
      { team_id: 1, team_name: 'Alpha', placement: 1, kills: 2, placement_points: 10, kill_points: 2, total_points: 12 },
      { team_id: 1, team_name: 'Alpha', placement: 9, kills: 8, placement_points: 0, kill_points: 8, total_points: 8 },

      // Team B: total=20, placement=11, kills=9, best=11 (beats Alpha on placement_points)
      { team_id: 2, team_name: 'Bravo', placement: 2, kills: 5, placement_points: 6, kill_points: 5, total_points: 11 },
      { team_id: 2, team_name: 'Bravo', placement: 3, kills: 4, placement_points: 5, kill_points: 4, total_points: 9 },

      // Team C: total=20, placement=10, kills=10, best=15 (ties Alpha on total, placement, kills; beats Alpha on best_single_match)
      { team_id: 3, team_name: 'Charlie', placement: 1, kills: 5, placement_points: 10, kill_points: 5, total_points: 15 },
      { team_id: 3, team_name: 'Charlie', placement: 12, kills: 5, placement_points: 0, kill_points: 5, total_points: 5 },

      // Team D: total=25 (clear 1st)
      { team_id: 4, team_name: 'Delta', placement: 1, kills: 15, placement_points: 10, kill_points: 15, total_points: 25 },
    ];

    const standings = aggregateAndSortStandings(scoreEntries, ruleVersion.tiebreaker_order_json);

    assert.deepEqual(
      standings.map((s) => s.team_name),
      ['Delta', 'Bravo', 'Charlie', 'Alpha']
    );
    assert.deepEqual(
      standings.map((s) => s.rank),
      [1, 2, 3, 4]
    );
  });
});
