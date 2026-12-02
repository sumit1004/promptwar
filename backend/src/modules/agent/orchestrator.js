import { query } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getTournamentContext, parseJsonField } from '../tournaments/tournaments.service.js';
import {
  createApprovalRequest,
  registerApprovalResumeHandler,
} from '../approvals/approvals.service.js';
import { requiresHumanApproval } from './policies/approvalPolicy.js';
import { generateExecutionPlan, replanExecution } from './planner.js';
import {
  buildIdempotencyKey,
  executeStepWithRetry,
  recordToolExecutionRow,
} from './executor.js';
import { verifyTournamentInvariants } from './verifier.js';
import {
  buildGeneralRecoveryProposal,
  buildWithdrawalRecoveryProposal,
  classifyError,
} from './recovery.js';
import {
  createInitialMemory,
  loadExecutionMemory,
  recordReplanEvent,
  recordStepResult,
  recordVerifierResult,
  resolveStepArgs,
  saveExecutionState,
} from './memory.js';

const MAX_STEPS = 12;
const MAX_REPLANS = 2;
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

async function recordAgentStep(
  {
    runId,
    stepIndex,
    plannedStepIndex = null,
    phase,
    toolName = null,
    inputJson = null,
    thoughtSummary,
    status = 'COMPLETED',
  },
  io,
  tournamentId
) {
  const res = await query(
    `INSERT INTO agent_steps (
      run_id, step_index, planned_step_index, phase, tool_name, input_json, thought_summary, status, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      runId,
      stepIndex,
      plannedStepIndex,
      phase,
      toolName,
      inputJson ? JSON.stringify(inputJson) : null,
      thoughtSummary,
      status,
      status === 'COMPLETED' || status === 'FAILED' ? new Date() : null,
    ]
  );

  const stepObj = {
    id: res.insertId,
    run_id: runId,
    step_index: stepIndex,
    planned_step_index: plannedStepIndex,
    phase,
    tool_name: toolName,
    thought_summary: thoughtSummary,
    status,
  };

  emitRunEvent(io, tournamentId, runId, 'agent:step_updated', stepObj);
  return stepObj;
}

/**
 * Shared bounded execution loop used by both initial runGoal() and resumeRunAfterApproval().
 */
export async function executeRunLoop(runId, io = null) {
  const startTime = Date.now();
  const [runRow] = await query(`SELECT * FROM agent_runs WHERE id = ? LIMIT 1`, [runId]);
  if (!runRow) {
    throw new AppError(404, 'AGENT_RUN_NOT_FOUND', `Agent run ${runId} not found`);
  }

  const organizationId = runRow.organization_id;
  let tournamentId = runRow.tournament_id;
  const userId = runRow.triggered_by_user_id;

  const state = await loadExecutionMemory(runId);
  let plan = state.plan || { steps: [] };
  let memory = state.memory || createInitialMemory(runId);
  let currentStepIndex = state.currentStepIndex || 0;
  let replanCount = state.replanCount || 0;

  const [maxStepRow] = await query(
    `SELECT COALESCE(MAX(step_index), 0) AS max_idx FROM agent_steps WHERE run_id = ?`,
    [runId]
  );
  let eventCursor = Number(maxStepRow?.max_idx || 0) + 1;

  try {
    while (currentStepIndex < (plan.steps || []).length) {
      if (Date.now() - startTime > WALL_CLOCK_LIMIT_MS) {
        throw new AppError(408, 'AGENT_TIMEOUT', 'Agent run exceeded 60-second wall-clock guard');
      }
      if (eventCursor > MAX_STEPS * 3) {
        throw new AppError(400, 'STEP_BUDGET_EXCEEDED', 'Agent run exceeded maximum step budget');
      }

      const [liveStatus] = await query(`SELECT status FROM agent_runs WHERE id = ? LIMIT 1`, [runId]);
      if (liveStatus?.status === 'CANCELLED') {
        return getAgentRunById(runId, organizationId);
      }

      const plannedStep = plan.steps[currentStepIndex];
      const plannedIdx = plannedStep.step_index ?? currentStepIndex + 1;

      // Refresh tournament context before each step to avoid stale state
      const effectiveTournamentId =
        tournamentId ||
        (plannedStep.args?.tournamentId && typeof plannedStep.args.tournamentId === 'number'
          ? plannedStep.args.tournamentId
          : null);

      const tournamentContext = effectiveTournamentId
        ? await getTournamentContext(effectiveTournamentId, organizationId)
        : null;

      // Resolve $ref dependencies deterministically against execution memory
      let toolArgs = resolveStepArgs(plannedStep.args || {}, memory);

      if (!tournamentId && toolArgs.tournamentId) {
        tournamentId = Number(toolArgs.tournamentId);
        await query(`UPDATE agent_runs SET tournament_id = ? WHERE id = ?`, [tournamentId, runId]);
      }

      // Enrich propose_schedule_change with concrete waitlist/group recovery diff
      if (plannedStep.tool_name === 'propose_schedule_change' && (tournamentId || toolArgs.tournamentId)) {
        const diff = await buildWithdrawalRecoveryProposal(
          tournamentId || toolArgs.tournamentId,
          toolArgs.groupSize || 12
        );
        toolArgs.promoteRegistrationIds = diff.promoteRegistrationIds;
        toolArgs.proposedDiff = diff;
      }

      // Human-in-the-loop Approval Gate Check
      if (requiresHumanApproval(plannedStep.tool_name, toolArgs, tournamentContext)) {
        const gateStep = await recordAgentStep(
          {
            runId,
            stepIndex: eventCursor++,
            plannedStepIndex: plannedIdx,
            phase: 'APPROVAL_GATE',
            toolName: plannedStep.tool_name,
            inputJson: toolArgs,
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
            stepId: gateStep.id,
            actionType: plannedStep.tool_name,
            title: `Approve ${plannedStep.tool_name.replace(/_/g, ' ')}`,
            description: plannedStep.purpose || `Agent requested execution of ${plannedStep.tool_name}`,
            reason: runRow.goal,
            payload: {
              args: toolArgs,
              gateStepId: gateStep.id,
              plannedStepIndex: plannedIdx,
              replanVersion: replanCount,
              remainingSteps: plan.steps.slice(currentStepIndex + 1),
            },
            evidence: toolArgs.proposedDiff || null,
            impactSummary: toolArgs.proposedDiff
              ? `Promotes ${toolArgs.proposedDiff.promoteRegistrationIds?.length || 0} waitlisted teams; projected active: ${toolArgs.proposedDiff.projectedActiveCount}`
              : `Executes ${plannedStep.tool_name} on tournament #${tournamentId || toolArgs.tournamentId || ''}`,
            riskLevel: 'HIGH',
            requestedByUserId: userId,
          },
          io
        );

        await saveExecutionState(runId, { plan, memory, currentStepIndex, replanCount });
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
          stepIndex: eventCursor++,
          plannedStepIndex: plannedIdx,
          phase: 'TOOL_CALL',
          toolName: plannedStep.tool_name,
          inputJson: toolArgs,
          thoughtSummary: `${plannedStep.tool_name}: ${plannedStep.purpose || ''}`,
          status: 'RUNNING',
        },
        io,
        tournamentId
      );

      try {
        const { output } = await executeStepWithRetry({
          runId,
          stepId: stepRow.id,
          replanVersion: replanCount,
          plannedStepIndex: plannedIdx,
          toolName: plannedStep.tool_name,
          args: toolArgs,
          context: {
            organizationId,
            tournamentId: tournamentId || toolArgs.tournamentId || null,
            userId,
            agentRunId: runId,
            io,
          },
        });

        if (!tournamentId && output?.tournament?.id) {
          tournamentId = Number(output.tournament.id);
          await query(`UPDATE agent_runs SET tournament_id = ? WHERE id = ?`, [tournamentId, runId]);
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

        // Observe & Persist into Execution Memory
        memory = recordStepResult(memory, plannedIdx, {
          tool: plannedStep.tool_name,
          status: 'COMPLETED',
          output,
        });

        await recordAgentStep(
          {
            runId,
            stepIndex: eventCursor++,
            plannedStepIndex: plannedIdx,
            phase: 'OBSERVE',
            toolName: plannedStep.tool_name,
            thoughtSummary: `Observed output from ${plannedStep.tool_name} and saved to execution memory.`,
            status: 'COMPLETED',
          },
          io,
          tournamentId
        );

        // Deterministic Verifier check
        if (['create_groups', 'generate_schedule', 'import_registrations'].includes(plannedStep.tool_name)) {
          const verification = await verifyTournamentInvariants(
            tournamentId || toolArgs.tournamentId,
            plannedStep.tool_name
          );
          memory = recordVerifierResult(memory, plannedIdx, verification);

          await recordAgentStep(
            {
              runId,
              stepIndex: eventCursor++,
              plannedStepIndex: plannedIdx,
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
            throw new AppError(
              409,
              'INVARIANT_VIOLATION',
              'Post-step invariant verification failed',
              verification.violations
            );
          }
        }

        currentStepIndex += 1;
        await saveExecutionState(runId, { plan, memory, currentStepIndex, replanCount });
      } catch (stepErr) {
        await query(
          `UPDATE agent_steps SET status = 'FAILED', completed_at = NOW() WHERE id = ?`,
          [stepRow.id]
        );

        memory = recordStepResult(memory, plannedIdx, {
          tool: plannedStep.tool_name,
          status: 'FAILED',
          error: { code: stepErr.code || 'ERROR', message: stepErr.message },
        });

        const category = classifyError(stepErr);
        const recoveryAdvice = buildGeneralRecoveryProposal({
          error: stepErr,
          category,
          failedStep: plannedStep,
          tournamentContext,
        });

        if (!recoveryAdvice.recoverable || replanCount >= MAX_REPLANS) {
          await saveExecutionState(runId, { plan, memory, currentStepIndex, replanCount });
          throw stepErr;
        }

        // Bounded Observe -> Recover -> Replan
        replanCount += 1;
        const revised = await replanExecution({
          goal: runRow.goal,
          tournamentContext,
          executionMemory: memory,
          failedStep: plannedStep,
          error: stepErr,
        });

        if (!revised.needsRecovery || !Array.isArray(revised.steps) || revised.steps.length === 0) {
          await saveExecutionState(runId, { plan, memory, currentStepIndex, replanCount });
          throw stepErr;
        }

        memory = recordReplanEvent(memory, {
          reason: recoveryAdvice.reason,
          replanCount,
          revisedSteps: revised.steps,
        });

        plan = {
          ...plan,
          steps: [...plan.steps.slice(0, currentStepIndex), ...revised.steps].slice(0, MAX_STEPS),
        };

        await recordAgentStep(
          {
            runId,
            stepIndex: eventCursor++,
            plannedStepIndex: plannedIdx,
            phase: 'RECOVER',
            thoughtSummary: `Re-plan #${replanCount} (${revised.plannerMode}): ${recoveryAdvice.reason}`,
            status: 'COMPLETED',
          },
          io,
          tournamentId
        );

        await saveExecutionState(runId, { plan, memory, currentStepIndex, replanCount });
      }
    }

    await query(
      `UPDATE agent_runs SET status = 'COMPLETED', summary = ?, completed_at = NOW() WHERE id = ?`,
      [`Completed ${plan.steps?.length || 0} planned step(s) for goal: "${runRow.goal}"`, runId]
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

export async function runGoal({
  organizationId,
  tournamentId = null,
  userId = null,
  goal,
  triggerType = 'USER_PROMPT',
  io = null,
}) {
  const tournamentContext = tournamentId
    ? await getTournamentContext(tournamentId, organizationId)
    : null;

  const runRes = await query(
    `INSERT INTO agent_runs (
      organization_id, tournament_id, triggered_by_user_id, trigger_type, goal, status, started_at
    ) VALUES (?, ?, ?, ?, ?, 'RUNNING', NOW())`,
    [organizationId, tournamentId, userId, triggerType, goal]
  );
  const runId = runRes.insertId;

  emitRunEvent(io, tournamentId, runId, 'agent:run_updated', {
    id: runId,
    status: 'RUNNING',
    goal,
  });

  const plan = await generateExecutionPlan(goal, tournamentContext);
  const boundedPlan = {
    ...plan,
    steps: (plan.steps || []).slice(0, MAX_STEPS),
  };
  const initialMemory = createInitialMemory(runId, {
    tournamentId,
    tournamentStatus: tournamentContext?.tournament?.status || null,
  });

  await saveExecutionState(runId, {
    plan: boundedPlan,
    memory: initialMemory,
    currentStepIndex: 0,
    replanCount: 0,
  });

  await recordAgentStep(
    {
      runId,
      stepIndex: 0,
      phase: 'PLAN',
      thoughtSummary: plan.needsClarification
        ? `Clarification needed: ${plan.clarificationQuestion}`
        : `Planned ${boundedPlan.steps.length} step(s) via ${plan.plannerMode}.`,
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

  return executeRunLoop(runId, io);
}

/**
 * Atomically claims a WAITING_APPROVAL run, records the approved tool output in memory & tool_executions,
 * advances the cursor, and resumes remaining steps through executeRunLoop().
 */
export async function resumeRunAfterApproval(
  runId,
  { approvalId, actionType = null, args = {}, stepId = null, executionResult, io }
) {
  const claimRes = await query(
    `UPDATE agent_runs
     SET status = 'RUNNING', summary = ?
     WHERE id = ? AND status = 'WAITING_APPROVAL'`,
    [`Resuming after approval #${approvalId}...`, runId]
  );

  if (!claimRes.affectedRows || claimRes.affectedRows === 0) {
    return null;
  }

  const [run] = await query(`SELECT * FROM agent_runs WHERE id = ? LIMIT 1`, [runId]);
  if (!run) return null;

  await query(
    `UPDATE agent_steps
     SET status = 'COMPLETED', completed_at = NOW()
     WHERE run_id = ? AND phase = 'APPROVAL_GATE' AND status = 'WAITING'`,
    [runId]
  );

  const state = await loadExecutionMemory(runId);
  let plan = state.plan;
  let memory = state.memory || createInitialMemory(runId);
  let currentStepIndex = state.currentStepIndex || 0;
  const replanCount = state.replanCount || 0;

  // Backward compatibility for legacy approvals without persisted plan_json
  if ((!plan || !Array.isArray(plan.steps) || plan.steps.length === 0) && approvalId) {
    const [appRow] = await query(`SELECT payload_json FROM approvals WHERE id = ? LIMIT 1`, [approvalId]);
    const legacyPayload = parseJsonField(appRow?.payload_json, {});
    if (Array.isArray(legacyPayload.remainingSteps)) {
      plan = { steps: legacyPayload.remainingSteps };
      currentStepIndex = 0;
    }
  } else {
    const gatedStep = plan.steps[currentStepIndex];
    const plannedIdx = gatedStep?.step_index ?? currentStepIndex + 1;

    if (actionType && actionType !== 'VISION_RESULT_REVIEW') {
      const idempKey = buildIdempotencyKey({
        runId,
        replanVersion: replanCount,
        plannedStepIndex: plannedIdx,
        stepId,
        toolName: actionType,
      });

      await recordToolExecutionRow({
        runId,
        stepId,
        idempotencyKey: idempKey,
        toolName: actionType,
        args,
        output: executionResult,
        status: 'SUCCESS',
        durationMs: 0,
      });

      memory = recordStepResult(memory, plannedIdx, {
        tool: actionType,
        status: 'COMPLETED',
        output: executionResult,
      });
    }

    currentStepIndex += 1;
  }

  await saveExecutionState(runId, { plan, memory, currentStepIndex, replanCount });

  emitRunEvent(io, run.tournament_id, runId, 'agent:run_updated', {
    id: runId,
    status: 'RUNNING',
    approvalId,
  });

  return executeRunLoop(runId, io);
}

registerApprovalResumeHandler(resumeRunAfterApproval);

/**
 * Startup recovery: marks orphaned RUNNING runs (interrupted by server crash/restart)
 * as FAILED with a structured reason rather than silently repeating uncertain mutations.
 */
export async function recoverStaleRunsOnStartup() {
  const staleRuns = await query(
    `SELECT id, organization_id, tournament_id
     FROM agent_runs
     WHERE status = 'RUNNING'`
  );

  for (const r of staleRuns) {
    await query(
      `UPDATE agent_runs
       SET status = 'FAILED',
           error_message = 'SERVER_RESTART_INTERRUPTED: Run was interrupted by server restart before completion. Inspect execution memory before retrying.',
           completed_at = NOW()
       WHERE id = ? AND status = 'RUNNING'`,
      [r.id]
    );
  }

  return { recoveredCount: staleRuns.length };
}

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
    run: {
      ...runs[0],
      plan_json: parseJsonField(runs[0].plan_json, null),
      execution_memory_json: parseJsonField(runs[0].execution_memory_json, null),
    },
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
