import { query } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import {
  createApprovalRequest,
  registerApprovalResumeHandler,
} from '../approvals/approvals.service.js';
import { requiresHumanApproval } from './policies/approvalPolicy.js';
import { generateExecutionPlan } from './planner.js';
import { executeStepWithRetry } from './executor.js';
import { verifyTournamentInvariants } from './verifier.js';
import { buildWithdrawalRecoveryProposal } from './recovery.js';

const MAX_STEPS = 12;
const WALL_CLOCK_LIMIT_MS = 60_000;

function emitRunEvent(io, tournamentId, runId, eventName, payload) {
  if (!io) return;
  if (tournamentId) {
    io.to(`tournament_${tournamentId}`).emit(eventName, payload);
  }
  if (runId) {
    io.to(`run_${runId}`).emit(eventName, payload);
  }
}

async function recordAgentStep({ runId, stepIndex, phase, thoughtSummary, status = 'COMPLETED' }, io, tournamentId) {
  const res = await query(
    `INSERT INTO agent_steps (run_id, step_index, phase, thought_summary, status, completed_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      runId,
      stepIndex,
      phase,
      thoughtSummary,
      status,
      status === 'COMPLETED' || status === 'FAILED' ? new Date() : null,
    ]
  );

  const stepObj = {
    id: res.insertId,
    run_id: runId,
    step_index: stepIndex,
    phase,
    thought_summary: thoughtSummary,
    status,
  };

  emitRunEvent(io, tournamentId, runId, 'agent:step_updated', stepObj);
  return stepObj;
}

export async function runGoal({
  organizationId,
  tournamentId = null,
  userId = null,
  goal,
  triggerType = 'USER_PROMPT',
  io = null,
}) {
  const startTime = Date.now();
  const tournamentContext = tournamentId
    ? await getTournamentContext(tournamentId, organizationId)
    : null;

  const [runRes] = [
    await query(
      `INSERT INTO agent_runs (
        organization_id, tournament_id, triggered_by_user_id, trigger_type, goal, status, started_at
      ) VALUES (?, ?, ?, ?, ?, 'RUNNING', NOW())`,
      [organizationId, tournamentId, userId, triggerType, goal]
    ),
  ];
  const runId = runRes.insertId;

  emitRunEvent(io, tournamentId, runId, 'agent:run_updated', {
    id: runId,
    status: 'RUNNING',
    goal,
  });

  try {
    const plan = await generateExecutionPlan(goal, tournamentContext);

    await recordAgentStep(
      {
        runId,
        stepIndex: 0,
        phase: 'PLAN',
        thoughtSummary: plan.needsClarification
          ? `Clarification needed: ${plan.clarificationQuestion}`
          : `Planned ${plan.steps.length} step(s) via ${plan.plannerMode}.`,
        status: 'COMPLETED',
      },
      io,
      tournamentId
    );

    if (plan.needsClarification) {
      await query(
        `UPDATE agent_runs SET status = 'NEEDS_CLARIFICATION', summary = ?, completed_at = NOW() WHERE id = ?`,
        [plan.clarificationQuestion, runId]
      );
      emitRunEvent(io, tournamentId, runId, 'agent:run_updated', {
        id: runId,
        status: 'NEEDS_CLARIFICATION',
        summary: plan.clarificationQuestion,
      });
      return getAgentRunById(runId, organizationId);
    }

    const boundedSteps = plan.steps.slice(0, MAX_STEPS);
    let stepCursor = 1;
    let lastPreparedSnapshotId = null;

    for (const plannedStep of boundedSteps) {
      if (Date.now() - startTime > WALL_CLOCK_LIMIT_MS) {
        throw new AppError(408, 'AGENT_TIMEOUT', 'Agent run exceeded 60-second wall-clock guard');
      }

      const [runStatusRow] = await query(`SELECT status FROM agent_runs WHERE id = ? LIMIT 1`, [runId]);
      if (runStatusRow?.status === 'CANCELLED') {
        return getAgentRunById(runId, organizationId);
      }

      let toolArgs = { ...(plannedStep.args || {}) };
      if (plannedStep.tool_name === 'publish_leaderboard' && lastPreparedSnapshotId) {
        toolArgs.snapshotId = lastPreparedSnapshotId;
      }

      // Enrich propose_schedule_change with concrete waitlist/group recovery diff
      if (plannedStep.tool_name === 'propose_schedule_change' && tournamentId) {
        const diff = await buildWithdrawalRecoveryProposal(tournamentId, toolArgs.groupSize || 16);
        toolArgs.promoteRegistrationIds = diff.promoteRegistrationIds;
        toolArgs.proposedDiff = diff;
      }

      // Human-in-the-loop Approval Gate Check
      if (requiresHumanApproval(plannedStep.tool_name, toolArgs, tournamentContext)) {
        const gateStep = await recordAgentStep(
          {
            runId,
            stepIndex: stepCursor++,
            phase: 'APPROVAL_GATE',
            thoughtSummary: `Paused for organizer approval before executing ${plannedStep.tool_name}.`,
            status: 'WAITING',
          },
          io,
          tournamentId
        );

        const approval = await createApprovalRequest(
          {
            organizationId,
            tournamentId,
            runId,
            actionType: plannedStep.tool_name,
            title: `Approve ${plannedStep.tool_name.replace(/_/g, ' ')}`,
            description: plannedStep.purpose || `Agent requested execution of ${plannedStep.tool_name}`,
            reason: goal,
            payload: {
              args: toolArgs,
              gateStepId: gateStep.id,
              remainingSteps: boundedSteps.slice(boundedSteps.indexOf(plannedStep) + 1),
            },
            evidence: toolArgs.proposedDiff || null,
            impactSummary: toolArgs.proposedDiff
              ? `Promotes ${toolArgs.proposedDiff.promoteRegistrationIds?.length || 0} waitlisted teams; projected active: ${toolArgs.proposedDiff.projectedActiveCount}`
              : `Executes ${plannedStep.tool_name} on tournament #${tournamentId}`,
            riskLevel: 'HIGH',
            requestedByUserId: userId,
          },
          io
        );

        await query(
          `UPDATE agent_runs SET status = 'WAITING_APPROVAL', summary = ? WHERE id = ?`,
          [`Waiting for human approval #${approval.id} (${plannedStep.tool_name}).`, runId]
        );

        emitRunEvent(io, tournamentId, runId, 'agent:run_updated', {
          id: runId,
          status: 'WAITING_APPROVAL',
          approvalId: approval.id,
        });

        return getAgentRunById(runId, organizationId);
      }

      const stepRow = await recordAgentStep(
        {
          runId,
          stepIndex: stepCursor++,
          phase: 'TOOL_CALL',
          thoughtSummary: `${plannedStep.tool_name}: ${plannedStep.purpose || ''}`,
          status: 'RUNNING',
        },
        io,
        tournamentId
      );

      const { output } = await executeStepWithRetry({
        runId,
        stepId: stepRow.id,
        toolName: plannedStep.tool_name,
        args: toolArgs,
        context: {
          organizationId,
          tournamentId,
          userId,
          agentRunId: runId,
          io,
        },
      });

      if (plannedStep.tool_name === 'prepare_leaderboard' && output?.snapshotId) {
        lastPreparedSnapshotId = output.snapshotId;
      }

      await query(
        `UPDATE agent_steps SET status = 'COMPLETED', completed_at = NOW() WHERE id = ?`,
        [stepRow.id]
      );
      emitRunEvent(io, tournamentId, runId, 'agent:step_updated', {
        id: stepRow.id,
        run_id: runId,
        status: 'COMPLETED',
      });

      // Deterministic Verifier check after mutating steps
      if (['create_groups', 'generate_schedule', 'import_registrations'].includes(plannedStep.tool_name)) {
        const verification = await verifyTournamentInvariants(tournamentId, plannedStep.tool_name);
        await recordAgentStep(
          {
            runId,
            stepIndex: stepCursor++,
            phase: 'VERIFY',
            thoughtSummary: verification.passed
              ? `Verified invariants for ${plannedStep.tool_name}: all checks passed.`
              : `Invariant violations detected: ${JSON.stringify(verification.violations)}`,
            status: verification.passed ? 'COMPLETED' : 'FAILED',
          },
          io,
          tournamentId
        );
        if (!verification.passed) {
          throw new AppError(409, 'INVARIANT_VIOLATION', 'Post-step invariant verification failed', verification.violations);
        }
      }
    }

    await query(
      `UPDATE agent_runs SET status = 'COMPLETED', summary = ?, completed_at = NOW() WHERE id = ?`,
      [`Completed ${boundedSteps.length} step(s) for goal: "${goal}"`, runId]
    );
    emitRunEvent(io, tournamentId, runId, 'agent:run_updated', {
      id: runId,
      status: 'COMPLETED',
    });

    return getAgentRunById(runId, organizationId);
  } catch (err) {
    await query(
      `UPDATE agent_runs SET status = 'FAILED', error_message = ?, completed_at = NOW() WHERE id = ?`,
      [err.message || 'Agent run failed', runId]
    );
    emitRunEvent(io, tournamentId, runId, 'agent:run_updated', {
      id: runId,
      status: 'FAILED',
      error: err.message,
    });
    return getAgentRunById(runId, organizationId);
  }
}

export async function resumeRunAfterApproval(runId, { approvalId, executionResult, io }) {
  const [run] = await query(`SELECT * FROM agent_runs WHERE id = ? LIMIT 1`, [runId]);
  if (!run || run.status !== 'WAITING_APPROVAL') {
    return null;
  }

  await query(
    `UPDATE agent_steps
     SET status = 'COMPLETED', completed_at = NOW()
     WHERE run_id = ? AND phase = 'APPROVAL_GATE' AND status = 'WAITING'`,
    [runId]
  );

  await query(
    `UPDATE agent_runs
     SET status = 'COMPLETED', summary = ?, completed_at = NOW()
     WHERE id = ?`,
    [`Approval #${approvalId} granted and executed successfully.`, runId]
  );

  emitRunEvent(io, run.tournament_id, runId, 'agent:run_updated', {
    id: runId,
    status: 'COMPLETED',
    approvalId,
    executionResult,
  });

  return getAgentRunById(runId, run.organization_id);
}

registerApprovalResumeHandler(resumeRunAfterApproval);

export async function listAgentRuns(organizationId, tournamentId = null) {
  const conditions = ['organization_id = ?'];
  const params = [organizationId];
  if (tournamentId) {
    conditions.push('tournament_id = ?');
    params.push(tournamentId);
  }
  return query(
    `SELECT * FROM agent_runs WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT 50`,
    params
  );
}

export async function getAgentRunById(runId, organizationId) {
  const runs = await query(
    `SELECT * FROM agent_runs WHERE id = ? AND organization_id = ? LIMIT 1`,
    [runId, organizationId]
  );
  if (runs.length === 0) {
    throw new AppError(404, 'AGENT_RUN_NOT_FOUND', `Agent run ${runId} not found`);
  }

  const steps = await query(
    `SELECT * FROM agent_steps WHERE run_id = ? ORDER BY step_index ASC`,
    [runId]
  );
  const executions = await query(
    `SELECT * FROM tool_executions WHERE run_id = ? ORDER BY id ASC`,
    [runId]
  );

  return {
    run: runs[0],
    steps,
    executions,
  };
}

export async function cancelAgentRun(runId, organizationId, io = null) {
  const existing = await getAgentRunById(runId, organizationId);
  await query(
    `UPDATE agent_runs SET status = 'CANCELLED', completed_at = NOW() WHERE id = ?`,
    [runId]
  );
  emitRunEvent(io, existing.run.tournament_id, runId, 'agent:run_updated', {
    id: runId,
    status: 'CANCELLED',
  });
  return getAgentRunById(runId, organizationId);
}
