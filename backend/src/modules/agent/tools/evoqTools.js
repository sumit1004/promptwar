import { z } from 'zod';
import { query } from '../../../db/pool.js';
import {
  createTournament,
  getTournamentContext,
  transitionTournamentStatus,
  updateTournament,
} from '../../tournaments/tournaments.service.js';
import { reviewRegistration } from '../../registrations/registrations.service.js';
import { verifyPaymentDecision } from '../../payments/payments.service.js';
import { withdrawTeam } from '../../teams/teams.service.js';
import { qualifyTeamsForNextRound } from '../../groups/groups.service.js';
import { getTournamentAnalytics } from '../../analytics/analytics.service.js';
import { resolveDispute } from '../../disputes/disputes.service.js';

export const evoqTools = [
  {
    name: 'create_tournament',
    description: 'Create a new DRAFT tournament with versioned ruleset v1.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      name: z.string().min(3).max(200),
      game_title: z.string().default('BGMI'),
      format: z.enum(['BATTLE_ROYALE', 'BRACKET', 'LEAGUE']).default('BATTLE_ROYALE'),
      max_teams: z.coerce.number().int().min(2).max(512).default(12),
      team_size: z.coerce.number().int().min(2).max(12).default(4),
      group_size: z.coerce.number().int().min(2).max(32).default(12),
      entry_fee: z.coerce.number().min(0).default(0),
      prize_pool: z.coerce.number().min(0).default(0),
    }),
    geminiDeclaration: {
      name: 'create_tournament',
      description: 'Create a new DRAFT tournament.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          game_title: { type: 'string' },
          max_teams: { type: 'integer' },
          team_size: { type: 'integer' },
          group_size: { type: 'integer' },
          entry_fee: { type: 'number' },
          prize_pool: { type: 'number' },
        },
        required: ['name'],
      },
    },
    execute: async (args, context) => {
      return createTournament(context.organizationId, context.userId, args);
    },
  },
  {
    name: 'update_tournament',
    description: 'Update tournament configuration fields while unlocked.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      name: z.string().min(3).max(200).optional(),
      max_teams: z.coerce.number().int().min(2).max(512).optional(),
      entry_fee: z.coerce.number().min(0).optional(),
      prize_pool: z.coerce.number().min(0).optional(),
      description: z.string().max(2000).optional(),
    }),
    geminiDeclaration: {
      name: 'update_tournament',
      description: 'Update tournament configuration.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          name: { type: 'string' },
          max_teams: { type: 'integer' },
          entry_fee: { type: 'number' },
          prize_pool: { type: 'number' },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      const { tournamentId, ...patch } = args;
      return updateTournament(tournamentId, context.organizationId, patch, {
        actorType: 'AGENT',
        userId: context.userId,
      });
    },
  },
  {
    name: 'publish_tournament',
    description: 'Publish a DRAFT tournament to the public EvoQ discovery hub.',
    riskLevel: 'CRITICAL_APPROVAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
    }),
    geminiDeclaration: {
      name: 'publish_tournament',
      description: 'Publish a DRAFT tournament.',
      parameters: {
        type: 'object',
        properties: { tournamentId: { type: 'integer' } },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      return transitionTournamentStatus(args.tournamentId, context.organizationId, 'PUBLISHED', {
        actorType: 'AGENT',
        userId: context.userId,
        agentRunId: context.agentRunId,
      });
    },
  },
  {
    name: 'transition_registration_status',
    description: 'Open or close tournament registration (REGISTRATION_OPEN or REGISTRATION_CLOSED).',
    riskLevel: 'APPROVAL_CONDITIONAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      targetStatus: z.enum(['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'READY', 'LIVE']),
      forceApproval: z.boolean().optional(),
    }),
    geminiDeclaration: {
      name: 'transition_registration_status',
      description: 'Transition tournament registration or live status.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          targetStatus: { type: 'string', enum: ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'READY', 'LIVE'] },
        },
        required: ['tournamentId', 'targetStatus'],
      },
    },
    execute: async (args, context) => {
      return transitionTournamentStatus(args.tournamentId, context.organizationId, args.targetStatus, {
        actorType: 'AGENT',
        userId: context.userId,
        agentRunId: context.agentRunId,
      });
    },
  },
  {
    name: 'review_registration',
    description: 'Approve, reject, or waitlist an individual team registration.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      registrationId: z.coerce.number().int().positive(),
      decision: z.enum(['APPROVED', 'REJECTED', 'WAITLISTED']),
    }),
    geminiDeclaration: {
      name: 'review_registration',
      description: 'Approve, reject, or waitlist a registration.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          registrationId: { type: 'integer' },
          decision: { type: 'string', enum: ['APPROVED', 'REJECTED', 'WAITLISTED'] },
        },
        required: ['tournamentId', 'registrationId', 'decision'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return reviewRegistration(args.registrationId, args.tournamentId, args.decision, {
        actorType: 'AGENT',
        userId: context.userId,
      });
    },
  },
  {
    name: 'verify_payment',
    description: 'Verify or reject a submitted entry-fee payment record.',
    riskLevel: 'CRITICAL_APPROVAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      paymentId: z.coerce.number().int().positive(),
      decision: z.enum(['PAID', 'PAYMENT_FAILED', 'REFUNDED']),
      notes: z.string().optional(),
    }),
    geminiDeclaration: {
      name: 'verify_payment',
      description: 'Verify or reject a submitted payment record.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          paymentId: { type: 'integer' },
          decision: { type: 'string', enum: ['PAID', 'PAYMENT_FAILED', 'REFUNDED'] },
          notes: { type: 'string' },
        },
        required: ['tournamentId', 'paymentId', 'decision'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return verifyPaymentDecision(args.tournamentId, args.paymentId, context.userId, {
        decision: args.decision,
        notes: args.notes || null,
      });
    },
  },
  {
    name: 'withdraw_team',
    description: 'Withdraw an active team from a tournament and return impact metadata.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      teamId: z.coerce.number().int().positive(),
      reason: z.string().default('Withdrawn via agent operation'),
    }),
    geminiDeclaration: {
      name: 'withdraw_team',
      description: 'Withdraw a team from the tournament.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          teamId: { type: 'integer' },
          reason: { type: 'string' },
        },
        required: ['tournamentId', 'teamId'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return withdrawTeam(args.tournamentId, args.teamId, args.reason, {
        actorType: 'AGENT',
        userId: context.userId,
        agentRunId: context.agentRunId,
      });
    },
  },
  {
    name: 'qualify_next_round',
    description: 'Select top teams from a completed round using deterministic standings and create the next round.',
    riskLevel: 'APPROVAL_CONDITIONAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      sourceRoundId: z.coerce.number().int().positive(),
      nextRoundName: z.string().default('Finals'),
      advancePerGroup: z.coerce.number().int().min(1).max(16).default(4),
      groupSize: z.coerce.number().int().min(2).max(32).default(12),
      forceApproval: z.boolean().optional(),
    }),
    geminiDeclaration: {
      name: 'qualify_next_round',
      description: 'Qualify top teams from a round into the next round.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          sourceRoundId: { type: 'integer' },
          nextRoundName: { type: 'string' },
          advancePerGroup: { type: 'integer' },
        },
        required: ['tournamentId', 'sourceRoundId'],
      },
    },
    execute: async (args, context) => {
      return qualifyTeamsForNextRound(
        args.tournamentId,
        context.organizationId,
        {
          sourceRoundId: args.sourceRoundId,
          nextRoundName: args.nextRoundName,
          advancePerGroup: args.advancePerGroup,
          groupSize: args.groupSize,
        },
        { actorType: 'AGENT', userId: context.userId, agentRunId: context.agentRunId }
      );
    },
  },
  {
    name: 'release_room_credentials',
    description: 'Release match lobby code and password to eligible registered participants.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      matchId: z.coerce.number().int().positive(),
    }),
    geminiDeclaration: {
      name: 'release_room_credentials',
      description: 'Release match lobby credentials to participants.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          matchId: { type: 'integer' },
        },
        required: ['tournamentId', 'matchId'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      await query(
        `UPDATE matches SET credentials_released = 1, credentials_released_at = NOW()
         WHERE id = ? AND tournament_id = ?`,
        [args.matchId, args.tournamentId]
      );
      return { matchId: args.matchId, credentialsReleased: true };
    },
  },
  {
    name: 'get_tournament_analytics',
    description: 'Retrieve deterministic SQL aggregations for tournament registrations, matches, and eliminations.',
    riskLevel: 'READ',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
    }),
    geminiDeclaration: {
      name: 'get_tournament_analytics',
      description: 'Get tournament analytics and KPIs.',
      parameters: {
        type: 'object',
        properties: { tournamentId: { type: 'integer' } },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return getTournamentAnalytics(args.tournamentId);
    },
  },
  {
    name: 'resolve_dispute_case',
    description: 'Resolve or dismiss a tournament dispute case with a resolution note.',
    riskLevel: 'CRITICAL_APPROVAL',
    zodSchema: z.object({
      disputeId: z.coerce.number().int().positive(),
      status: z.enum(['INVESTIGATING', 'RESOLVED', 'DISMISSED']).default('RESOLVED'),
      resolutionNote: z.string().min(3),
    }),
    geminiDeclaration: {
      name: 'resolve_dispute_case',
      description: 'Resolve a tournament dispute.',
      parameters: {
        type: 'object',
        properties: {
          disputeId: { type: 'integer' },
          status: { type: 'string', enum: ['INVESTIGATING', 'RESOLVED', 'DISMISSED'] },
          resolutionNote: { type: 'string' },
        },
        required: ['disputeId', 'resolutionNote'],
      },
    },
    execute: async (args, context) => {
      return resolveDispute(args.disputeId, context.organizationId, context.userId, {
        status: args.status,
        resolutionNote: args.resolutionNote,
      });
    },
  },
];
