import { query } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { parseJsonField } from '../tournaments/tournaments.service.js';

export function createInitialMemory(runId, contextSnapshot = null) {
  return {
    runId: String(runId),
    steps: {},
    verifications: [],
    replanHistory: [],
    contextSnapshot: contextSnapshot || {},
    replanCount: 0,
  };
}

export async function loadExecutionMemory(runId) {
  const rows = await query(
    `SELECT id, plan_json, execution_memory_json, current_step_index, replan_count
     FROM agent_runs
     WHERE id = ?
     LIMIT 1`,
    [runId]
  );
  if (rows.length === 0) {
    throw new AppError(404, 'AGENT_RUN_NOT_FOUND', `Agent run ${runId} not found`);
  }
  const row = rows[0];
  return {
    plan: parseJsonField(row.plan_json, { steps: [] }),
    memory: parseJsonField(row.execution_memory_json, createInitialMemory(runId)),
    currentStepIndex: Number(row.current_step_index || 0),
    replanCount: Number(row.replan_count || 0),
  };
}

export async function saveExecutionState(runId, { plan, memory, currentStepIndex, replanCount } = {}) {
  const updates = [];
  const params = [];

  if (plan !== undefined) {
    updates.push('plan_json = ?');
    params.push(JSON.stringify(plan));
  }
  if (memory !== undefined) {
    updates.push('execution_memory_json = ?');
    params.push(JSON.stringify(memory));
  }
  if (currentStepIndex !== undefined) {
    updates.push('current_step_index = ?');
    params.push(Number(currentStepIndex));
  }
  if (replanCount !== undefined) {
    updates.push('replan_count = ?');
    params.push(Number(replanCount));
  }

  if (updates.length === 0) return;

  await query(`UPDATE agent_runs SET ${updates.join(', ')} WHERE id = ?`, [...params, runId]);
}

export function recordStepResult(memory, plannedStepIndex, { tool, status, output = null, error = null }) {
  const next = {
    ...memory,
    steps: {
      ...(memory.steps || {}),
      [String(plannedStepIndex)]: {
        tool,
        status,
        output,
        error,
        recordedAt: new Date().toISOString(),
      },
    },
  };
  return next;
}

export function recordVerifierResult(memory, plannedStepIndex, verification) {
  return {
    ...memory,
    verifications: [
      ...(memory.verifications || []),
      {
        plannedStepIndex,
        passed: Boolean(verification?.passed),
        checks: verification?.checks || [],
        violations: verification?.violations || [],
        recordedAt: new Date().toISOString(),
      },
    ],
  };
}

export function recordReplanEvent(memory, { reason, replanCount, revisedSteps = [] }) {
  return {
    ...memory,
    replanCount,
    replanHistory: [
      ...(memory.replanHistory || []),
      {
        replanCount,
        reason,
        revisedStepCount: revisedSteps.length,
        recordedAt: new Date().toISOString(),
      },
    ],
  };
}

function getByPath(obj, dotPath) {
  const parts = String(dotPath).split('.').filter(Boolean);
  let cursor = obj;
  for (const part of parts) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(cursor, part)) {
      return undefined;
    }
    cursor = cursor[part];
  }
  return cursor;
}

function resolveRefString(refPath, memory, visitedRefs = new Set()) {
  if (visitedRefs.has(refPath)) {
    throw new AppError(400, 'CIRCULAR_DEPENDENCY', `Circular dependency detected for "${refPath}"`);
  }

  const match = /^steps\.([^.]+)\.output(?:\.(.+))?$/.exec(refPath.trim());
  if (!match) {
    throw new AppError(400, 'INVALID_DEPENDENCY_REF', `Invalid dependency reference "${refPath}"`);
  }

  const [, stepKey, outputPath] = match;
  const stepRecord = memory?.steps?.[stepKey];

  if (!stepRecord) {
    throw new AppError(
      400,
      'MISSING_DEPENDENCY_OUTPUT',
      `Referenced step "${stepKey}" has not been executed yet (ref: "${refPath}")`
    );
  }
  if (stepRecord.status !== 'COMPLETED') {
    throw new AppError(
      400,
      'DEPENDENCY_NOT_COMPLETED',
      `Referenced step "${stepKey}" has status ${stepRecord.status}, expected COMPLETED`
    );
  }

  const resolvedValue = outputPath ? getByPath(stepRecord.output, outputPath) : stepRecord.output;
  if (resolvedValue === undefined) {
    throw new AppError(
      400,
      'MISSING_DEPENDENCY_OUTPUT',
      `Dependency output path "${refPath}" resolved to undefined`
    );
  }

  if (typeof resolvedValue === 'string' && resolvedValue.startsWith('$ref:')) {
    const nextVisited = new Set(visitedRefs);
    nextVisited.add(refPath);
    return resolveRefString(resolvedValue.slice(5), memory, nextVisited);
  }

  return resolvedValue;
}

/**
 * Deterministically resolves `$ref:steps.<idx>.output.<path>` and `${steps.<idx>.output.<path>}`
 * inside nested objects and arrays using completed step outputs in execution memory.
 */
export function resolveStepArgs(args, memory) {
  if (args === null || args === undefined) return args;

  if (typeof args === 'string') {
    if (args.startsWith('$ref:')) {
      return resolveRefString(args.slice(5), memory);
    }
    if (args.includes('${steps.')) {
      return args.replace(/\$\{(steps\.[^}]+)\}/g, (_full, innerPath) => {
        const val = resolveRefString(innerPath, memory);
        return typeof val === 'object' ? JSON.stringify(val) : String(val);
      });
    }
    return args;
  }

  if (Array.isArray(args)) {
    return args.map((item) => resolveStepArgs(item, memory));
  }

  if (typeof args === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(args)) {
      out[k] = resolveStepArgs(v, memory);
    }
    return out;
  }

  return args;
}
