import { z } from 'zod';
import { query } from '../../../db/pool.js';
import { getTournamentContext } from '../../tournaments/tournaments.service.js';
import { submitManualOrCsvResult } from '../../results/results.service.js';
import { calculateMatchScores, computeStandings } from '../../scoring/scoring.service.js';
import {
  prepareLeaderboardSnapshot,
  publishLeaderboardSnapshot,
} from '../../leaderboard/leaderboard.service.js';

/**
 * Pure deterministic anomaly detector for match result entries.
 * Flags confidence < 0.85, duplicate placements, unregistered player IDs, and impossible kill counts.
 */
export function detectResultAnomaliesPure(
  parsedEntries = [],
  { registeredInGameIds = new Set(), maxKillsPerMatch = 35, confidenceThreshold = 0.85 } = {}
) {
  const anomalies = [];
  const seenPlacements = new Map();

  for (let idx = 0; idx < parsedEntries.length; idx++) {
    const entry = parsedEntries[idx];
    const placement = Number(entry.placement);
    const kills = Number(entry.kills ?? 0);
    const confidence = entry.confidence !== undefined && entry.confidence !== null
      ? Number(entry.confidence)
      : 1.0;
    const teamLabel = entry.raw_team_name || entry.extracted_team_name || `Entry #${idx + 1}`;

    if (confidence < confidenceThreshold) {
      anomalies.push({
        code: 'LOW_CONFIDENCE',
        severity: 'MEDIUM',
        team: teamLabel,
        placement,
        confidence,
        message: `Extraction confidence ${confidence.toFixed(2)} is below threshold ${confidenceThreshold}.`,
      });
    }

    if (Number.isFinite(placement) && placement > 0) {
      if (seenPlacements.has(placement)) {
        anomalies.push({
          code: 'DUPLICATE_PLACEMENT',
          severity: 'HIGH',
          team: teamLabel,
          placement,
          conflictingTeam: seenPlacements.get(placement),
          message: `Duplicate placement #${placement} detected between "${seenPlacements.get(placement)}" and "${teamLabel}".`,
        });
      } else {
        seenPlacements.set(placement, teamLabel);
      }
    }

    if (kills < 0 || kills > maxKillsPerMatch) {
      anomalies.push({
        code: 'IMPOSSIBLE_KILL_COUNT',
        severity: 'HIGH',
        team: teamLabel,
        kills,
        message: `Suspicious kill count (${kills}) exceeds plausible limit (${maxKillsPerMatch}).`,
      });
    }

    if (Array.isArray(entry.detected_players) && registeredInGameIds.size > 0) {
      for (const playerId of entry.detected_players) {
        const normalizedId = String(playerId || '').trim().toLowerCase();
        if (normalizedId && !registeredInGameIds.has(normalizedId)) {
          anomalies.push({
            code: 'UNREGISTERED_PLAYER_ID',
            severity: 'HIGH',
            team: teamLabel,
            in_game_id: playerId,
            message: `Detected player ID "${playerId}" is not registered in this tournament.`,
          });
        }
      }
    }
  }

  return {
    hasAnomalies: anomalies.length > 0,
    anomalyCount: anomalies.length,
    anomalies,
  };
}

export const operationsTools = [
  {
    name: 'extract_match_result',
    description: 'Save extracted or submitted match results as a DRAFT submission for review.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      matchId: z.coerce.number().int().positive(),
      sourceType: z.enum(['SCREENSHOT_AI', 'CSV', 'MANUAL']).default('MANUAL'),
      entries: z.array(z.record(z.any())).min(1),
      rawJson: z.record(z.any()).optional().nullable(),
    }),
    geminiDeclaration: {
      name: 'extract_match_result',
      description: 'Save extracted match result entries as a DRAFT submission.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          matchId: { type: 'integer' },
          sourceType: { type: 'string', enum: ['SCREENSHOT_AI', 'CSV', 'MANUAL'] },
          entries: { type: 'array', items: { type: 'object' } },
        },
        required: ['tournamentId', 'matchId', 'entries'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return submitManualOrCsvResult(
        args.matchId,
        args.tournamentId,
        args.sourceType,
        args.entries,
        args.rawJson || null,
        { actorType: 'AGENT', userId: context.userId }
      );
    },
  },
  {
    name: 'calculate_scores',
    description: 'Deterministically compute match scores or cumulative tournament standings using the active rule version.',
    riskLevel: 'READ',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      matchId: z.coerce.number().int().positive().optional(),
      roundId: z.coerce.number().int().positive().optional(),
      entries: z.array(z.record(z.any())).optional(),
    }),
    geminiDeclaration: {
      name: 'calculate_scores',
      description: 'Compute deterministic match scores or tournament standings.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          matchId: { type: 'integer' },
          roundId: { type: 'integer' },
          entries: { type: 'array', items: { type: 'object' } },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      const ctx = await getTournamentContext(args.tournamentId, context.organizationId);
      if (args.matchId && Array.isArray(args.entries) && args.entries.length > 0) {
        const scores = calculateMatchScores(args.matchId, args.entries, ctx.activeRule);
        return { matchId: args.matchId, scores };
      }
      return computeStandings(args.tournamentId, args.roundId || null);
    },
  },
  {
    name: 'detect_result_anomalies',
    description: 'Audit parsed match results for low confidence (< 0.85), duplicate placements, unregistered player IDs, or impossible kill counts.',
    riskLevel: 'READ',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      entries: z.array(z.record(z.any())).min(1),
    }),
    geminiDeclaration: {
      name: 'detect_result_anomalies',
      description: 'Audit parsed match results for confidence, duplicate placement, or roster anomalies.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          entries: { type: 'array', items: { type: 'object' } },
        },
        required: ['tournamentId', 'entries'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      const players = await query(
        `SELECT tp.in_game_id
         FROM team_players tp
         INNER JOIN teams t ON t.id = tp.team_id
         WHERE tp.tournament_id = ? AND t.status = 'ACTIVE'`,
        [args.tournamentId]
      );
      const registeredInGameIds = new Set(players.map((p) => String(p.in_game_id).toLowerCase()));
      return detectResultAnomaliesPure(args.entries, { registeredInGameIds });
    },
  },
  {
    name: 'prepare_leaderboard',
    description: 'Compute and save an unpublished leaderboard snapshot ready for organizer review.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      roundId: z.coerce.number().int().positive().optional().nullable(),
    }),
    geminiDeclaration: {
      name: 'prepare_leaderboard',
      description: 'Save an unpublished leaderboard snapshot.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          roundId: { type: 'integer' },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return prepareLeaderboardSnapshot(args.tournamentId, args.roundId || null);
    },
  },
  {
    name: 'publish_leaderboard',
    description: 'Publish a leaderboard snapshot to the public hub and broadcast live to OBS overlays.',
    riskLevel: 'CRITICAL_APPROVAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      snapshotId: z.coerce.number().int().positive(),
    }),
    geminiDeclaration: {
      name: 'publish_leaderboard',
      description: 'Publish a prepared leaderboard snapshot live.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          snapshotId: { type: 'integer' },
        },
        required: ['tournamentId', 'snapshotId'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return publishLeaderboardSnapshot(
        args.tournamentId,
        args.snapshotId,
        context.userId,
        context.io || null
      );
    },
  },
];
