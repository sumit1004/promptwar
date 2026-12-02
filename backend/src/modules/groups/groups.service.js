import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';

function getGroupLabel(index) {
  let label = '';
  let n = index;
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return `Group ${label}`;
}

/**
 * Pure deterministic snake-seeding allocator.
 * Distributes teams evenly across ceil(teams.length / groupSize) groups
 * and verifies that every team is assigned once and no group exceeds capacity.
 */
export function distributeTeamsBalanced(teams, groupSize = 16) {
  if (!Array.isArray(teams) || teams.length === 0) {
    throw new AppError(400, 'NO_ACTIVE_TEAMS', 'No active teams available to allocate into groups');
  }
  if (!Number.isInteger(groupSize) || groupSize < 1) {
    throw new AppError(400, 'INVALID_GROUP_SIZE', 'groupSize must be a positive integer');
  }

  const sorted = [...teams].sort((a, b) => {
    const seedA = a.seed_number ?? Number.MAX_SAFE_INTEGER;
    const seedB = b.seed_number ?? Number.MAX_SAFE_INTEGER;
    if (seedA !== seedB) return seedA - seedB;
    return Number(a.id) - Number(b.id);
  });

  const numGroups = Math.ceil(sorted.length / groupSize);
  const groups = Array.from({ length: numGroups }, (_, idx) => ({
    name: getGroupLabel(idx),
    capacity: groupSize,
    teams: [],
  }));

  // Snake seeding across groups: 0..k-1, k-1..0, ...
  for (let i = 0; i < sorted.length; i++) {
    const cycle = Math.floor(i / numGroups);
    const posInCycle = i % numGroups;
    const groupIdx = cycle % 2 === 0 ? posInCycle : numGroups - 1 - posInCycle;
    groups[groupIdx].teams.push({
      team: sorted[i],
      slotNumber: groups[groupIdx].teams.length + 1,
    });
  }

  // Strict invariant verification
  const assignedIds = new Set();
  for (const g of groups) {
    if (g.teams.length > g.capacity) {
      throw new AppError(500, 'GROUP_CAPACITY_EXCEEDED', `${g.name} exceeded capacity ${g.capacity}`);
    }
    for (const item of g.teams) {
      if (assignedIds.has(item.team.id)) {
        throw new AppError(500, 'DUPLICATE_TEAM_ASSIGNMENT', `Team ${item.team.id} assigned more than once`);
      }
      assignedIds.add(item.team.id);
    }
  }

  if (assignedIds.size !== sorted.length) {
    throw new AppError(500, 'INCOMPLETE_GROUP_ALLOCATION', 'Not all active teams were assigned to groups');
  }

  return groups;
}

/**
 * Sequential Fill-First group allocator (EvoQ group-based model).
 * Fills the current group up to groupSize before creating/filling the next group.
 * Two teams will never be split into two groups when one group can accommodate them.
 */
export function allocateTeamsFillFirst(teams, groupSize = 12) {
  if (!Array.isArray(teams) || teams.length === 0) {
    throw new AppError(400, 'NO_ACTIVE_TEAMS', 'No active teams available to allocate into groups');
  }
  if (!Number.isInteger(groupSize) || groupSize < 1) {
    throw new AppError(400, 'INVALID_GROUP_SIZE', 'groupSize must be a positive integer');
  }

  const sorted = [...teams].sort((a, b) => {
    const seedA = a.seed_number ?? Number.MAX_SAFE_INTEGER;
    const seedB = b.seed_number ?? Number.MAX_SAFE_INTEGER;
    if (seedA !== seedB) return seedA - seedB;
    return Number(a.id) - Number(b.id);
  });

  const numGroups = Math.ceil(sorted.length / groupSize);
  const groups = [];

  for (let gIdx = 0; gIdx < numGroups; gIdx++) {
    const slice = sorted.slice(gIdx * groupSize, (gIdx + 1) * groupSize);
    groups.push({
      name: getGroupLabel(gIdx),
      capacity: groupSize,
      teams: slice.map((team, idx) => ({
        team,
        slotNumber: idx + 1,
      })),
    });
  }

  return groups;
}

export async function listGroupsForTournament(tournamentId) {
  const groups = await query(
    `SELECT g.*, r.name AS round_name, r.round_number
     FROM \`groups\` g
     INNER JOIN rounds r ON r.id = g.round_id
     WHERE g.tournament_id = ?
     ORDER BY r.round_number ASC, g.id ASC`,
    [tournamentId]
  );

  const assignments = await query(
    `SELECT gt.group_id, gt.slot_number, t.id AS team_id, t.name AS team_name, t.tag AS team_tag, t.seed_number
     FROM group_teams gt
     INNER JOIN teams t ON t.id = gt.team_id
     INNER JOIN \`groups\` g ON g.id = gt.group_id
     WHERE g.tournament_id = ?
     ORDER BY gt.group_id ASC, gt.slot_number ASC`,
    [tournamentId]
  );

  const byGroup = new Map();
  for (const row of assignments) {
    if (!byGroup.has(row.group_id)) byGroup.set(row.group_id, []);
    byGroup.get(row.group_id).push(row);
  }

  return groups.map((g) => ({
    ...g,
    teams: byGroup.get(g.id) || [],
  }));
}

export async function generateBalancedGroups(
  tournamentId,
  organizationId,
  {
    roundName = 'Qualifiers Round 1',
    format = 'BATTLE_ROYALE',
    groupSize = 12,
    advanceCount = 8,
    resetExisting = true,
    fillMode = 'FILL_FIRST',
  } = {},
  actor = {}
) {
  return withTransaction(async (conn) => {
    const [tRows] = await conn.execute(
      `SELECT id, name, format, group_size, is_locked FROM tournaments WHERE id = ? AND organization_id = ? FOR UPDATE`,
      [tournamentId, organizationId]
    );
    if (tRows.length === 0) {
      throw new AppError(404, 'TOURNAMENT_NOT_FOUND', `Tournament ${tournamentId} not found`);
    }
    if (tRows[0].is_locked) {
      throw new AppError(400, 'TOURNAMENT_LOCKED', 'Completed tournament records are locked');
    }

    const effectiveGroupSize = Number(groupSize || tRows[0].group_size || 12);

    const [activeTeams] = await conn.execute(
      `SELECT id, name, tag, seed_number
       FROM teams
       WHERE tournament_id = ? AND status = 'ACTIVE'
       ORDER BY seed_number ASC, id ASC`,
      [tournamentId]
    );

    const distributedGroups =
      fillMode === 'SNAKE'
        ? distributeTeamsBalanced(activeTeams, effectiveGroupSize)
        : allocateTeamsFillFirst(activeTeams, effectiveGroupSize);

    const [existingRounds] = await conn.execute(
      `SELECT id, round_number FROM rounds WHERE tournament_id = ? AND name = ? LIMIT 1`,
      [tournamentId, roundName]
    );

    let roundId;
    if (existingRounds.length > 0) {
      roundId = existingRounds[0].id;
      if (resetExisting) {
        await conn.execute(`DELETE FROM \`groups\` WHERE round_id = ?`, [roundId]);
      } else {
        const [existingGroups] = await conn.execute(
          `SELECT COUNT(*) AS cnt FROM \`groups\` WHERE round_id = ?`,
          [roundId]
        );
        if (Number(existingGroups[0].cnt) > 0) {
          throw new AppError(
            409,
            'GROUPS_ALREADY_EXIST',
            `Groups already exist for round "${roundName}". Set resetExisting=true to regenerate.`
          );
        }
      }
      await conn.execute(
        `UPDATE rounds SET format = ?, advancing_teams_per_group = ?, status = 'SCHEDULED' WHERE id = ?`,
        [format || tRows[0].format || 'BATTLE_ROYALE', Number(advanceCount), roundId]
      );
    } else {
      const [maxRound] = await conn.execute(
        `SELECT COALESCE(MAX(round_number), 0) AS max_num FROM rounds WHERE tournament_id = ?`,
        [tournamentId]
      );
      const nextRoundNum = Number(maxRound[0].max_num) + 1;

      const [roundRes] = await conn.execute(
        `INSERT INTO rounds (
          tournament_id, round_number, name, format, advancing_teams_per_group, status
        ) VALUES (?, ?, ?, ?, ?, 'SCHEDULED')`,
        [
          tournamentId,
          nextRoundNum,
          roundName,
          format || tRows[0].format || 'BATTLE_ROYALE',
          Number(advanceCount),
        ]
      );
      roundId = roundRes.insertId;
    }

    const createdGroups = [];
    for (const grp of distributedGroups) {
      const [gRes] = await conn.execute(
        `INSERT INTO \`groups\` (tournament_id, round_id, name, capacity, status)
         VALUES (?, ?, ?, ?, 'READY')`,
        [tournamentId, roundId, grp.name, grp.capacity]
      );
      const groupId = gRes.insertId;

      for (const item of grp.teams) {
        await conn.execute(
          `INSERT INTO group_teams (round_id, group_id, team_id, slot_number)
           VALUES (?, ?, ?, ?)`,
          [roundId, groupId, item.team.id, item.slotNumber]
        );
      }

      createdGroups.push({
        id: groupId,
        name: grp.name,
        capacity: grp.capacity,
        teamCount: grp.teams.length,
        teams: grp.teams.map((item) => ({
          id: item.team.id,
          name: item.team.name,
          tag: item.team.tag,
          slotNumber: item.slotNumber,
        })),
      });
    }

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
        event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, ?, 'GROUPS_GENERATED', ?, ?)`,
      [
        organizationId,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        actor.agentRunId || null,
        `Generated ${createdGroups.length} balanced groups for "${roundName}" (${activeTeams.length} teams).`,
        JSON.stringify({ roundId, groupCount: createdGroups.length, totalTeams: activeTeams.length }),
      ]
    );

    return {
      roundId,
      roundName,
      totalTeamsAssigned: activeTeams.length,
      groups: createdGroups,
    };
  });
}

/**
 * Qualify top teams from a completed round into the next round using deterministic standings.
 */
export async function qualifyTeamsForNextRound(
  tournamentId,
  organizationId,
  {
    sourceRoundId,
    nextRoundName = 'Finals',
    advancePerGroup = 4,
    groupSize = 12,
  } = {},
  actor = {}
) {
  const { computeStandings } = await import('../scoring/scoring.service.js');
  const standingsResult = await computeStandings(tournamentId, sourceRoundId);

  const [groupRows] = [
    await query(`SELECT id, name FROM \`groups\` WHERE tournament_id = ? AND round_id = ?`, [
      tournamentId,
      sourceRoundId,
    ]),
  ];
  const totalToAdvance = Math.max(1, groupRows.length * Number(advancePerGroup));
  const qualified = standingsResult.standings.slice(0, totalToAdvance);

  if (qualified.length === 0) {
    throw new AppError(400, 'NO_QUALIFIED_TEAMS', 'No confirmed standings available to qualify teams');
  }

  return withTransaction(async (conn) => {
    const [maxRound] = await conn.execute(
      `SELECT COALESCE(MAX(round_number), 0) AS max_num FROM rounds WHERE tournament_id = ?`,
      [tournamentId]
    );
    const nextRoundNum = Number(maxRound[0].max_num) + 1;

    const [roundRes] = await conn.execute(
      `INSERT INTO rounds (
        tournament_id, round_number, name, format, advancing_teams_per_group, status
      ) VALUES (?, ?, ?, 'BATTLE_ROYALE', ?, 'SCHEDULED')`,
      [tournamentId, nextRoundNum, nextRoundName, Number(advancePerGroup)]
    );
    const nextRoundId = roundRes.insertId;

    const teamsForNextRound = qualified.map((q, idx) => ({
      id: q.team_id,
      name: q.team_name,
      tag: q.team_tag,
      seed_number: idx + 1,
    }));

    const allocated = allocateTeamsFillFirst(teamsForNextRound, Number(groupSize));
    const createdGroups = [];

    for (const grp of allocated) {
      const [gRes] = await conn.execute(
        `INSERT INTO \`groups\` (tournament_id, round_id, name, capacity, status)
         VALUES (?, ?, ?, ?, 'READY')`,
        [tournamentId, nextRoundId, grp.name, grp.capacity]
      );
      for (const item of grp.teams) {
        await conn.execute(
          `INSERT INTO group_teams (round_id, group_id, team_id, slot_number)
           VALUES (?, ?, ?, ?)`,
          [nextRoundId, gRes.insertId, item.team.id, item.slotNumber]
        );
      }
      createdGroups.push({
        id: gRes.insertId,
        name: grp.name,
        teamCount: grp.teams.length,
      });
    }

    await conn.execute(
      `UPDATE rounds SET status = 'COMPLETED' WHERE id = ?`,
      [sourceRoundId]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
        event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, ?, 'TEAMS_QUALIFIED', ?, ?)`,
      [
        organizationId,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        actor.agentRunId || null,
        `Qualified ${qualified.length} teams from round #${sourceRoundId} into "${nextRoundName}".`,
        JSON.stringify({ sourceRoundId, nextRoundId, qualifiedTeamIds: qualified.map((q) => q.team_id) }),
      ]
    );

    return {
      sourceRoundId: Number(sourceRoundId),
      nextRoundId,
      nextRoundName,
      qualifiedCount: qualified.length,
      qualifiedTeams: qualified,
      groups: createdGroups,
    };
  });
}
