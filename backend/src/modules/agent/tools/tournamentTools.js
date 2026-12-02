import { z } from 'zod';
import {
  getTournamentContext,
  transitionTournamentStatus,
} from '../../tournaments/tournaments.service.js';
import {
  importRegistrations,
  listRegistrations,
  validateRegistrationBatch,
} from '../../registrations/registrations.service.js';
import { generateBalancedGroups } from '../../groups/groups.service.js';
import { generateSchedule } from '../../scheduling/scheduling.service.js';

export const tournamentTools = [
  {
    name: 'get_tournament_context',
    description: 'Fetch full tournament configuration, active rule version, and live operational counts.',
    riskLevel: 'READ',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
    }),
    geminiDeclaration: {
      name: 'get_tournament_context',
      description: 'Fetch full tournament configuration, active rule version, and live counts.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer', description: 'Tournament ID' },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      return getTournamentContext(args.tournamentId, context.organizationId);
    },
  },
  {
    name: 'list_registrations',
    description: 'List tournament registrations, optionally filtered by status (PENDING, APPROVED, WAITLISTED, REJECTED, WITHDRAWN).',
    riskLevel: 'READ',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      status: z.enum(['PENDING', 'ACCEPTED', 'APPROVED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN']).optional(),
    }),
    geminiDeclaration: {
      name: 'list_registrations',
      description: 'List tournament registrations optionally filtered by status.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          status: {
            type: 'string',
            enum: ['PENDING', 'ACCEPTED', 'APPROVED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN'],
          },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      const registrations = await listRegistrations(args.tournamentId, args.status);
      return { count: registrations.length, registrations };
    },
  },
  {
    name: 'validate_registrations',
    description: 'Validate a batch of registration rows against tournament squad size and duplicate in-game ID rules.',
    riskLevel: 'READ',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      rows: z.array(z.record(z.any())).min(1),
      columnMapping: z.record(z.string()).optional(),
    }),
    geminiDeclaration: {
      name: 'validate_registrations',
      description: 'Validate registration rows against squad size and duplicate ID rules.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          rows: { type: 'array', items: { type: 'object' } },
        },
        required: ['tournamentId', 'rows'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      return validateRegistrationBatch(args.tournamentId, args.rows, args.columnMapping || {});
    },
  },
  {
    name: 'import_registrations',
    description: 'Import validated registration rows into the tournament database with idempotency.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      fileName: z.string().default('agent-import.json'),
      rows: z.array(z.record(z.any())).min(1),
      columnMapping: z.record(z.string()).optional(),
    }),
    geminiDeclaration: {
      name: 'import_registrations',
      description: 'Import registration rows into the tournament database.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          fileName: { type: 'string' },
          rows: { type: 'array', items: { type: 'object' } },
        },
        required: ['tournamentId', 'rows'],
      },
    },
    execute: async (args, context) => {
      return importRegistrations(
        args.tournamentId,
        context.organizationId,
        args.fileName,
        args.rows,
        args.columnMapping || {},
        { actorType: 'AGENT', userId: context.userId, agentRunId: context.agentRunId }
      );
    },
  },
  {
    name: 'create_groups',
    description: 'Generate balanced snake-seeded groups for all ACTIVE teams in a tournament round.',
    riskLevel: 'APPROVAL_CONDITIONAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      roundName: z.string().default('Qualifiers Round 1'),
      format: z.enum(['BATTLE_ROYALE', 'BRACKET', 'LEAGUE']).default('BATTLE_ROYALE'),
      groupSize: z.coerce.number().int().min(2).max(32).default(16),
      advanceCount: z.coerce.number().int().min(1).max(32).default(8),
      resetExisting: z.boolean().default(true),
      forceApproval: z.boolean().optional(),
    }),
    geminiDeclaration: {
      name: 'create_groups',
      description: 'Generate balanced snake-seeded groups for active teams.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          roundName: { type: 'string' },
          groupSize: { type: 'integer' },
          advanceCount: { type: 'integer' },
          resetExisting: { type: 'boolean' },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      return generateBalancedGroups(
        args.tournamentId,
        context.organizationId,
        {
          roundName: args.roundName,
          format: args.format,
          groupSize: args.groupSize,
          advanceCount: args.advanceCount,
          resetExisting: args.resetExisting,
        },
        { actorType: 'AGENT', userId: context.userId, agentRunId: context.agentRunId }
      );
    },
  },
  {
    name: 'generate_schedule',
    description: 'Generate a conflict-free match schedule with rotating maps and lobby codes for a round.',
    riskLevel: 'APPROVAL_CONDITIONAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      roundId: z.coerce.number().int().positive().optional(),
      matchesPerGroup: z.coerce.number().int().min(1).max(12).default(3),
      startTimeIso: z.string().optional(),
      intervalMinutes: z.coerce.number().int().min(10).max(240).default(45),
      maps: z.array(z.string()).optional(),
      forceApproval: z.boolean().optional(),
    }),
    geminiDeclaration: {
      name: 'generate_schedule',
      description: 'Generate conflict-free match schedule for a tournament round.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          roundId: { type: 'integer' },
          matchesPerGroup: { type: 'integer' },
          startTimeIso: { type: 'string' },
          intervalMinutes: { type: 'integer' },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      return generateSchedule(
        args.tournamentId,
        context.organizationId,
        {
          roundId: args.roundId,
          matchesPerGroup: args.matchesPerGroup,
          startTimeIso: args.startTimeIso,
          intervalMinutes: args.intervalMinutes,
          maps: args.maps,
        },
        { actorType: 'AGENT', userId: context.userId, agentRunId: context.agentRunId }
      );
    },
  },
  {
    name: 'complete_tournament',
    description: 'Transition a LIVE tournament to COMPLETED status after final standings verification.',
    riskLevel: 'CRITICAL_APPROVAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
    }),
    geminiDeclaration: {
      name: 'complete_tournament',
      description: 'Mark a LIVE tournament as COMPLETED.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
        },
        required: ['tournamentId'],
      },
    },
    execute: async (args, context) => {
      return transitionTournamentStatus(
        args.tournamentId,
        context.organizationId,
        'COMPLETED',
        { actorType: 'AGENT', userId: context.userId, agentRunId: context.agentRunId }
      );
    },
  },
];
