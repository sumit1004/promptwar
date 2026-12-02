import { z } from 'zod';
import { query } from '../../../db/pool.js';
import { getTournamentContext } from '../../tournaments/tournaments.service.js';

export const governanceTools = [
  {
    name: 'draft_announcement',
    description: 'Draft an organizer announcement or captain notice without broadcasting it externally.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      channel: z.enum(['DISCORD', 'EMAIL', 'PUBLIC_FEED']).default('PUBLIC_FEED'),
      title: z.string().min(3).max(200),
      body: z.string().min(5).max(4000),
    }),
    geminiDeclaration: {
      name: 'draft_announcement',
      description: 'Draft an announcement for tournament captains or public feed.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          channel: { type: 'string', enum: ['DISCORD', 'EMAIL', 'PUBLIC_FEED'] },
          title: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['tournamentId', 'title', 'body'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      await query(
        `INSERT INTO activity_logs (
          organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
          event_type, message, metadata_json
        ) VALUES (?, ?, 'AGENT', ?, ?, 'ANNOUNCEMENT_DRAFTED', ?, ?)`,
        [
          context.organizationId,
          args.tournamentId,
          context.userId || null,
          context.agentRunId || null,
          `Drafted ${args.channel} announcement: "${args.title}"`,
          JSON.stringify(args),
        ]
      );
      return { drafted: true, ...args };
    },
  },
  {
    name: 'send_announcement',
    description: 'Broadcast an approved announcement to tournament captains and public channels.',
    riskLevel: 'CRITICAL_APPROVAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      channel: z.enum(['DISCORD', 'EMAIL', 'PUBLIC_FEED']).default('PUBLIC_FEED'),
      title: z.string().min(3).max(200),
      body: z.string().min(5).max(4000),
    }),
    geminiDeclaration: {
      name: 'send_announcement',
      description: 'Broadcast an approved announcement.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          channel: { type: 'string', enum: ['DISCORD', 'EMAIL', 'PUBLIC_FEED'] },
          title: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['tournamentId', 'title', 'body'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      await query(
        `INSERT INTO activity_logs (
          organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
          event_type, message, metadata_json
        ) VALUES (?, ?, 'AGENT', ?, ?, 'ANNOUNCEMENT_SENT', ?, ?)`,
        [
          context.organizationId,
          args.tournamentId,
          context.userId || null,
          context.agentRunId || null,
          `Sent ${args.channel} announcement: "${args.title}"`,
          JSON.stringify(args),
        ]
      );
      if (context.io) {
        context.io.to(`tournament_${args.tournamentId}`).emit('announcement:sent', args);
      }
      return { sent: true, sentAt: new Date().toISOString(), ...args };
    },
  },
  {
    name: 'create_dispute_case',
    description: 'Open a formal tournament dispute case for scoring, roster, or rule violation review.',
    riskLevel: 'SAFE_WRITE',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      matchId: z.coerce.number().int().positive().optional().nullable(),
      teamId: z.coerce.number().int().positive().optional().nullable(),
      category: z.enum(['SCORING', 'ROSTER', 'RULE_VIOLATION', 'TECHNICAL', 'OTHER']).default('SCORING'),
      summary: z.string().min(3).max(255),
      details: z.string().optional().nullable(),
      aiEvidenceSummary: z.string().optional().nullable(),
    }),
    geminiDeclaration: {
      name: 'create_dispute_case',
      description: 'Create a formal dispute case in the tournament.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          matchId: { type: 'integer' },
          teamId: { type: 'integer' },
          category: { type: 'string', enum: ['SCORING', 'ROSTER', 'RULE_VIOLATION', 'TECHNICAL', 'OTHER'] },
          summary: { type: 'string' },
          details: { type: 'string' },
        },
        required: ['tournamentId', 'summary'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      const res = await query(
        `INSERT INTO disputes (
          tournament_id, match_id, team_id, category, summary, details, ai_evidence_summary, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
        [
          args.tournamentId,
          args.matchId || null,
          args.teamId || null,
          args.category,
          args.summary,
          args.details || null,
          args.aiEvidenceSummary || null,
        ]
      );
      await query(
        `INSERT INTO activity_logs (
          organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
          event_type, message, metadata_json
        ) VALUES (?, ?, 'AGENT', ?, ?, 'DISPUTE_CREATED', ?, ?)`,
        [
          context.organizationId,
          args.tournamentId,
          context.userId || null,
          context.agentRunId || null,
          `Opened ${args.category} dispute #${res.insertId}: ${args.summary}`,
          JSON.stringify({ disputeId: res.insertId, matchId: args.matchId || null }),
        ]
      );
      return { disputeId: res.insertId, status: 'OPEN', summary: args.summary };
    },
  },
  {
    name: 'propose_schedule_change',
    description: 'Propose or apply a schedule/roster recovery change (such as promoting waitlisted teams and rebalancing groups).',
    riskLevel: 'APPROVAL_CONDITIONAL',
    zodSchema: z.object({
      tournamentId: z.coerce.number().int().positive(),
      reason: z.string().min(3),
      promoteRegistrationIds: z.array(z.coerce.number().int().positive()).default([]),
      rebalanceGroups: z.boolean().default(false),
      groupSize: z.coerce.number().int().min(2).max(32).default(16),
      proposedDiff: z.record(z.any()).optional(),
      forceApproval: z.boolean().optional(),
    }),
    geminiDeclaration: {
      name: 'propose_schedule_change',
      description: 'Apply or propose a schedule/group recovery change.',
      parameters: {
        type: 'object',
        properties: {
          tournamentId: { type: 'integer' },
          reason: { type: 'string' },
          promoteRegistrationIds: { type: 'array', items: { type: 'integer' } },
          rebalanceGroups: { type: 'boolean' },
        },
        required: ['tournamentId', 'reason'],
      },
    },
    execute: async (args, context) => {
      await getTournamentContext(args.tournamentId, context.organizationId);
      const { reviewRegistration } = await import('../../registrations/registrations.service.js');
      const { generateBalancedGroups } = await import('../../groups/groups.service.js');

      const promotedTeams = [];
      for (const regId of args.promoteRegistrationIds || []) {
        const res = await reviewRegistration(regId, args.tournamentId, 'APPROVED', {
          actorType: 'AGENT',
          userId: context.userId,
        });
        promotedTeams.push(res);
      }

      let rebalanced = null;
      if (args.rebalanceGroups) {
        rebalanced = await generateBalancedGroups(
          args.tournamentId,
          context.organizationId,
          { groupSize: args.groupSize, resetExisting: true },
          { actorType: 'AGENT', userId: context.userId, agentRunId: context.agentRunId }
        );
      }

      return {
        applied: true,
        reason: args.reason,
        promotedTeams,
        rebalanced,
        proposedDiff: args.proposedDiff || null,
      };
    },
  },
];
