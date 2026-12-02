import crypto from 'crypto';
import * as XLSX from 'xlsx';
import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';

/**
 * Parse a CSV or XLSX file buffer into an array of plain row objects using SheetJS.
 */
export function parseSpreadsheetBuffer(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return [];
  }
  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
}

/**
 * Normalize a raw row (possibly with columnMapping or flat player1_name/player1_id fields)
 * into a structured registration object.
 */
export function normalizeRegistrationRow(rawRow, columnMapping = {}, index = 0) {
  const mapped = {};
  if (columnMapping && Object.keys(columnMapping).length > 0) {
    for (const [targetKey, sourceKey] of Object.entries(columnMapping)) {
      mapped[targetKey] = rawRow[sourceKey];
    }
  }
  const src = { ...rawRow, ...mapped };

  let players = [];
  if (Array.isArray(src.players)) {
    players = src.players;
  } else if (typeof src.players_json === 'string' && src.players_json.trim()) {
    try {
      players = JSON.parse(src.players_json);
    } catch {
      players = [];
    }
  } else if (typeof src.players === 'string' && src.players.trim()) {
    try {
      players = JSON.parse(src.players);
    } catch {
      players = [];
    }
  } else {
    // Support flat spreadsheet columns: player1_name / player1_id ... player5_name / player5_id
    for (let i = 1; i <= 6; i++) {
      const ign = src[`player${i}_name`] ?? src[`player_${i}_name`] ?? src[`p${i}_name`];
      const igid = src[`player${i}_id`] ?? src[`player_${i}_id`] ?? src[`p${i}_id`];
      const roleRaw = src[`player${i}_role`] ?? src[`player_${i}_role`];
      if ((ign && String(ign).trim()) || (igid && String(igid).trim())) {
        players.push({
          in_game_name: String(ign || '').trim(),
          in_game_id: String(igid || '').trim(),
          role: String(roleRaw || (i <= 4 ? 'MAIN' : 'SUBSTITUTE')).toUpperCase() === 'SUBSTITUTE'
            ? 'SUBSTITUTE'
            : 'MAIN',
          is_captain: i === 1,
        });
      }
    }
  }

  const normalizedPlayers = Array.isArray(players)
    ? players.map((p, pIdx) => ({
        in_game_name: String(p?.in_game_name || p?.name || '').trim(),
        in_game_id: String(p?.in_game_id || p?.id || '').trim(),
        role: String(p?.role || 'MAIN').toUpperCase() === 'SUBSTITUTE' ? 'SUBSTITUTE' : 'MAIN',
        is_captain: Boolean(p?.is_captain ?? pIdx === 0),
      }))
    : [];

  const teamName = String(src.team_name ?? src.teamName ?? '').trim();
  const teamTag = String(src.team_tag ?? src.teamTag ?? '').trim();
  const captainName = String(src.captain_name ?? src.captainName ?? '').trim();
  const captainEmail = String(src.captain_email ?? src.captainEmail ?? '').trim();
  const captainDiscord = String(src.captain_discord ?? src.captainDiscord ?? '').trim();

  const idempotencyKey =
    String(src.idempotency_key || '').trim() ||
    crypto
      .createHash('sha256')
      .update(`${teamName.toLowerCase()}|${captainEmail.toLowerCase()}|${index}`)
      .digest('hex')
      .slice(0, 40);

  return {
    rowIndex: index + 1,
    idempotency_key: idempotencyKey,
    team_name: teamName,
    team_tag: teamTag,
    captain_name: captainName,
    captain_email: captainEmail,
    captain_discord: captainDiscord,
    players: normalizedPlayers,
  };
}

/**
 * Pure deterministic validator for registration batches.
 * Checks required fields, squad size (MAIN == team_size, SUB <= max_substitutes),
 * and duplicate team_name / in_game_id within the batch and against existing records.
 */
export function validateRegistrationRowsPure(
  rows,
  { teamSize = 4, maxSubstitutes = 1 },
  { existingTeamNames = new Set(), existingInGameIds = new Set() } = {}
) {
  const validRows = [];
  const invalidRows = [];

  const seenTeamNames = new Set(Array.from(existingTeamNames).map((n) => String(n).toLowerCase()));
  const seenInGameIds = new Set(Array.from(existingInGameIds).map((id) => String(id).toLowerCase()));

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]?.players ? rows[i] : normalizeRegistrationRow(rows[i], {}, i);
    const errors = [];

    if (!row.team_name) {
      errors.push({ code: 'MISSING_FIELD', field: 'team_name', message: 'team_name is required.' });
    }
    if (!row.team_tag) {
      errors.push({ code: 'MISSING_FIELD', field: 'team_tag', message: 'team_tag is required.' });
    }
    if (!row.captain_name) {
      errors.push({ code: 'MISSING_FIELD', field: 'captain_name', message: 'captain_name is required.' });
    }
    if (!row.captain_email) {
      errors.push({ code: 'MISSING_FIELD', field: 'captain_email', message: 'captain_email is required.' });
    }
    if (!Array.isArray(row.players) || row.players.length === 0) {
      errors.push({ code: 'MISSING_FIELD', field: 'players', message: 'players[] is required.' });
    }

    const mainPlayers = (row.players || []).filter((p) => p.role === 'MAIN');
    const subPlayers = (row.players || []).filter((p) => p.role === 'SUBSTITUTE');

    if (mainPlayers.length !== teamSize) {
      errors.push({
        code: 'INVALID_SQUAD_SIZE',
        field: 'players',
        expected: teamSize,
        actual: mainPlayers.length,
        message: `Requires exactly ${teamSize} MAIN players; received ${mainPlayers.length}.`,
      });
    }

    if (subPlayers.length > maxSubstitutes) {
      errors.push({
        code: 'TOO_MANY_SUBSTITUTES',
        field: 'players',
        maxAllowed: maxSubstitutes,
        actual: subPlayers.length,
        message: `Maximum ${maxSubstitutes} SUBSTITUTE players allowed; received ${subPlayers.length}.`,
      });
    }

    if (row.team_name) {
      const normName = row.team_name.toLowerCase();
      if (seenTeamNames.has(normName)) {
        errors.push({
          code: 'DUPLICATE_TEAM_NAME',
          field: 'team_name',
          value: row.team_name,
          message: `Duplicate team_name "${row.team_name}" in tournament or batch.`,
        });
      }
    }

    const rowPlayerIds = [];
    for (let pIdx = 0; pIdx < (row.players || []).length; pIdx++) {
      const player = row.players[pIdx];
      if (!player.in_game_name || !player.in_game_id) {
        errors.push({
          code: 'INVALID_PLAYER_DATA',
          field: `players[${pIdx}]`,
          message: 'Each player requires both in_game_name and in_game_id.',
        });
        continue;
      }
      const normId = player.in_game_id.toLowerCase();
      if (seenInGameIds.has(normId) || rowPlayerIds.includes(normId)) {
        errors.push({
          code: 'DUPLICATE_IN_GAME_ID',
          field: `players[${pIdx}].in_game_id`,
          value: player.in_game_id,
          message: `Duplicate in_game_id "${player.in_game_id}" in tournament or batch.`,
        });
      } else {
        rowPlayerIds.push(normId);
      }
    }

    if (errors.length > 0) {
      invalidRows.push({ ...row, validation_errors: errors });
    } else {
      seenTeamNames.add(row.team_name.toLowerCase());
      for (const pid of rowPlayerIds) {
        seenInGameIds.add(pid);
      }
      validRows.push(row);
    }
  }

  return {
    validRows,
    invalidRows,
    summary: {
      totalRows: rows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
  };
}

export async function validateRegistrationBatch(tournamentId, rows, columnMapping = {}) {
  const tRows = await query(
    `SELECT id, max_teams, team_size, max_substitutes FROM tournaments WHERE id = ? LIMIT 1`,
    [tournamentId]
  );
  if (tRows.length === 0) {
    throw new AppError(404, 'TOURNAMENT_NOT_FOUND', `Tournament ${tournamentId} not found`);
  }

  const tournament = tRows[0];
  const existingTeams = await query(
    `SELECT name FROM teams WHERE tournament_id = ? AND status != 'WITHDRAWN'`,
    [tournamentId]
  );
  const existingPlayers = await query(
    `SELECT tp.in_game_id
     FROM team_players tp
     INNER JOIN teams t ON t.id = tp.team_id
     WHERE tp.tournament_id = ? AND t.status != 'WITHDRAWN'`,
    [tournamentId]
  );

  const normalizedRows = rows.map((r, idx) => normalizeRegistrationRow(r, columnMapping, idx));

  return validateRegistrationRowsPure(
    normalizedRows,
    {
      teamSize: Number(tournament.team_size),
      maxSubstitutes: Number(tournament.max_substitutes),
    },
    {
      existingTeamNames: new Set(existingTeams.map((t) => t.name)),
      existingInGameIds: new Set(existingPlayers.map((p) => p.in_game_id)),
    }
  );
}

export async function importRegistrations(
  tournamentId,
  organizationId,
  fileName,
  rawRows,
  columnMapping = {},
  actor = {}
) {
  const tCheck = await query(
    `SELECT id, max_teams, team_size, max_substitutes FROM tournaments WHERE id = ? AND organization_id = ? LIMIT 1`,
    [tournamentId, organizationId]
  );
  if (tCheck.length === 0) {
    throw new AppError(404, 'TOURNAMENT_NOT_FOUND', `Tournament ${tournamentId} not found`);
  }
  const tournament = tCheck[0];

  const validation = await validateRegistrationBatch(tournamentId, rawRows, columnMapping);

  return withTransaction(async (conn) => {
    const [activeCountRow] = await conn.execute(
      `SELECT COUNT(*) AS cnt FROM teams WHERE tournament_id = ? AND status = 'ACTIVE'`,
      [tournamentId]
    );
    let currentActiveTeams = Number(activeCountRow[0].cnt);

    const [waitlistMaxRow] = await conn.execute(
      `SELECT COALESCE(MAX(waitlist_position), 0) AS max_pos
       FROM registrations WHERE tournament_id = ? AND status = 'WAITLISTED'`,
      [tournamentId]
    );
    let nextWaitlistPos = Number(waitlistMaxRow[0].max_pos) + 1;

    const sourceType = fileName?.toLowerCase().endsWith('.xlsx')
      ? 'XLSX'
      : fileName?.toLowerCase().endsWith('.csv')
      ? 'CSV'
      : 'JSON';

    const [importRes] = await conn.execute(
      `INSERT INTO registration_imports (
        tournament_id, source_type, original_filename, total_rows, imported_by_user_id
      ) VALUES (?, ?, ?, ?, ?)`,
      [tournamentId, sourceType, fileName || 'api-import.json', rawRows.length, actor.userId || null]
    );
    const importId = importRes.insertId;

    let approvedCount = 0;
    let waitlistedCount = 0;
    let rejectedCount = 0;

    for (const row of validation.validRows) {
      const [dupCheck] = await conn.execute(
        `SELECT id FROM registrations WHERE tournament_id = ? AND idempotency_key = ? LIMIT 1`,
        [tournamentId, row.idempotency_key]
      );
      if (dupCheck.length > 0) {
        continue;
      }

      const isWithinCap = currentActiveTeams < Number(tournament.max_teams);
      const regStatus = isWithinCap ? 'APPROVED' : 'WAITLISTED';
      const waitlistPos = isWithinCap ? null : nextWaitlistPos++;

      const [regRes] = await conn.execute(
        `INSERT INTO registrations (
          tournament_id, import_id, idempotency_key, team_name, team_tag,
          captain_name, captain_email, captain_discord, players_json,
          status, waitlist_position, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          tournamentId,
          importId,
          row.idempotency_key,
          row.team_name,
          row.team_tag,
          row.captain_name,
          row.captain_email,
          row.captain_discord || null,
          JSON.stringify(row.players),
          regStatus,
          waitlistPos,
        ]
      );

      if (isWithinCap) {
        currentActiveTeams += 1;
        approvedCount += 1;
        const [teamRes] = await conn.execute(
          `INSERT INTO teams (tournament_id, registration_id, name, tag, seed_number, status)
           VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
          [tournamentId, regRes.insertId, row.team_name, row.team_tag, currentActiveTeams]
        );
        const teamId = teamRes.insertId;

        for (const p of row.players) {
          await conn.execute(
            `INSERT INTO team_players (tournament_id, team_id, in_game_name, in_game_id, role, is_captain)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [tournamentId, teamId, p.in_game_name, p.in_game_id, p.role, p.is_captain ? 1 : 0]
          );
        }
      } else {
        waitlistedCount += 1;
      }
    }

    for (const inv of validation.invalidRows) {
      const [dupCheck] = await conn.execute(
        `SELECT id FROM registrations WHERE tournament_id = ? AND idempotency_key = ? LIMIT 1`,
        [tournamentId, inv.idempotency_key]
      );
      if (dupCheck.length > 0) {
        continue;
      }

      await conn.execute(
        `INSERT INTO registrations (
          tournament_id, import_id, idempotency_key, team_name, team_tag,
          captain_name, captain_email, captain_discord, players_json,
          status, validation_errors_json, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED', ?, NOW())`,
        [
          tournamentId,
          importId,
          inv.idempotency_key,
          inv.team_name || `Invalid Row ${inv.rowIndex}`,
          inv.team_tag || null,
          inv.captain_name || 'Unknown',
          inv.captain_email || null,
          inv.captain_discord || null,
          JSON.stringify(inv.players || []),
          JSON.stringify(inv.validation_errors),
        ]
      );
      rejectedCount += 1;
    }

    await conn.execute(
      `UPDATE registration_imports
       SET accepted_rows = ?, waitlisted_rows = ?, rejected_rows = ?
       WHERE id = ?`,
      [approvedCount, waitlistedCount, rejectedCount, importId]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, 'REGISTRATIONS_IMPORTED', ?, ?)`,
      [
        organizationId,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        `Imported ${rawRows.length} registrations (${approvedCount} approved, ${waitlistedCount} waitlisted, ${rejectedCount} rejected).`,
        JSON.stringify({ importId, approvedCount, waitlistedCount, rejectedCount }),
      ]
    );

    return {
      importId,
      summary: {
        totalRows: rawRows.length,
        approvedCount,
        waitlistedCount,
        rejectedCount,
      },
      invalidRows: validation.invalidRows,
    };
  });
}

export async function listRegistrations(tournamentId, statusFilter = null) {
  const conditions = ['tournament_id = ?'];
  const params = [tournamentId];

  if (statusFilter) {
    conditions.push('status = ?');
    params.push(String(statusFilter).toUpperCase());
  }

  return query(
    `SELECT * FROM registrations
     WHERE ${conditions.join(' AND ')}
     ORDER BY FIELD(status, 'PENDING', 'WAITLISTED', 'APPROVED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'),
              waitlist_position ASC, id ASC`,
    params
  );
}

export async function reviewRegistration(registrationId, tournamentId, decision, actor = {}) {
  const normalizedDecision = String(decision || '').toUpperCase().trim();
  const allowedDecisions = ['APPROVED', 'REJECTED', 'WAITLISTED'];
  if (!allowedDecisions.includes(normalizedDecision)) {
    throw new AppError(400, 'INVALID_DECISION', `Decision must be one of: ${allowedDecisions.join(', ')}`);
  }

  return withTransaction(async (conn) => {
    const [regRows] = await conn.execute(
      `SELECT r.*, t.organization_id, t.max_teams
       FROM registrations r
       INNER JOIN tournaments t ON t.id = r.tournament_id
       WHERE r.id = ? AND r.tournament_id = ?
       FOR UPDATE`,
      [registrationId, tournamentId]
    );

    if (regRows.length === 0) {
      throw new AppError(404, 'REGISTRATION_NOT_FOUND', `Registration ${registrationId} not found`);
    }

    const reg = regRows[0];
    let createdTeamId = null;

    if (normalizedDecision === 'APPROVED') {
      const [existingTeam] = await conn.execute(
        `SELECT id FROM teams WHERE registration_id = ? LIMIT 1`,
        [registrationId]
      );

      if (existingTeam.length === 0) {
        const [activeCount] = await conn.execute(
          `SELECT COUNT(*) AS cnt FROM teams WHERE tournament_id = ? AND status = 'ACTIVE'`,
          [tournamentId]
        );
        const seedNumber = Number(activeCount[0].cnt) + 1;

        const players = typeof reg.players_json === 'string'
          ? JSON.parse(reg.players_json)
          : reg.players_json || [];

        const [teamRes] = await conn.execute(
          `INSERT INTO teams (tournament_id, registration_id, name, tag, seed_number, status)
           VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
          [tournamentId, registrationId, reg.team_name, reg.team_tag, seedNumber]
        );
        createdTeamId = teamRes.insertId;

        for (const p of players) {
          await conn.execute(
            `INSERT INTO team_players (tournament_id, team_id, in_game_name, in_game_id, role, is_captain)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              tournamentId,
              createdTeamId,
              p.in_game_name,
              p.in_game_id,
              p.role === 'SUBSTITUTE' ? 'SUBSTITUTE' : 'MAIN',
              p.is_captain ? 1 : 0,
            ]
          );
        }
      }
    }

    let waitlistPos = null;
    if (normalizedDecision === 'WAITLISTED') {
      const [maxPos] = await conn.execute(
        `SELECT COALESCE(MAX(waitlist_position), 0) AS max_pos
         FROM registrations WHERE tournament_id = ? AND status = 'WAITLISTED'`,
        [tournamentId]
      );
      waitlistPos = Number(maxPos[0].max_pos) + 1;
    }

    await conn.execute(
      `UPDATE registrations
       SET status = ?, waitlist_position = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [normalizedDecision, waitlistPos, registrationId]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, 'REGISTRATION_REVIEWED', ?, ?)`,
      [
        reg.organization_id,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        `Registration "${reg.team_name}" marked ${normalizedDecision}.`,
        JSON.stringify({ registrationId, decision: normalizedDecision, createdTeamId }),
      ]
    );

    return {
      registrationId: Number(registrationId),
      status: normalizedDecision,
      waitlistPosition: waitlistPos,
      createdTeamId,
    };
  });
}
