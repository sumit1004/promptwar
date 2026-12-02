import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialMemory,
  recordStepResult,
  resolveStepArgs,
} from '../modules/agent/memory.js';
import { buildIdempotencyKey } from '../modules/agent/executor.js';
import { buildGeneralRecoveryProposal } from '../modules/agent/recovery.js';
import { listTools } from '../modules/agent/toolRegistry.js';
import { requiresHumanApproval } from '../modules/agent/policies/approvalPolicy.js';

describe('Phase 2 & 3 — Execution Memory, Dependency Resolver, Idempotency & Expanded Tools', () => {
  it('resolves nested $ref and embedded string dependencies from execution memory', () => {
    let mem = createInitialMemory(102);
    mem = recordStepResult(mem, 1, {
      tool: 'create_tournament',
      status: 'COMPLETED',
      output: { tournament: { id: 77, name: 'EvoQ Cup' } },
    });
    mem = recordStepResult(mem, 2, {
      tool: 'prepare_leaderboard',
      status: 'COMPLETED',
      output: { snapshotId: 55 },
    });

    const resolved = resolveStepArgs(
      {
        tournamentId: '$ref:steps.1.output.tournament.id',
        nested: { snapshotId: '$ref:steps.2.output.snapshotId' },
        arr: ['$ref:steps.1.output.tournament.id'],
        message: 'Published snapshot ${steps.2.output.snapshotId} for ${steps.1.output.tournament.name}',
      },
      mem
    );

    assert.equal(resolved.tournamentId, 77);
    assert.equal(resolved.nested.snapshotId, 55);
    assert.deepEqual(resolved.arr, [77]);
    assert.equal(resolved.message, 'Published snapshot 55 for EvoQ Cup');
  });

  it('rejects missing, uncompleted, or undefined dependency references safely', () => {
    let mem = createInitialMemory(103);
    mem = recordStepResult(mem, 1, {
      tool: 'get_tournament_context',
      status: 'FAILED',
      error: { message: 'DB error' },
    });

    assert.throws(
      () => resolveStepArgs({ tournamentId: '$ref:steps.99.output.id' }, mem),
      (err) => err.code === 'MISSING_DEPENDENCY_OUTPUT'
    );

    assert.throws(
      () => resolveStepArgs({ tournamentId: '$ref:steps.1.output.id' }, mem),
      (err) => err.code === 'DEPENDENCY_NOT_COMPLETED'
    );

    mem = recordStepResult(mem, 2, {
      tool: 'prepare_leaderboard',
      status: 'COMPLETED',
      output: { snapshotId: 10 },
    });

    assert.throws(
      () => resolveStepArgs({ missing: '$ref:steps.2.output.nonExistentKey' }, mem),
      (err) => err.code === 'MISSING_DEPENDENCY_OUTPUT'
    );
  });

  it('builds stable idempotency keys independent of agent_steps DB row IDs', () => {
    const key1 = buildIdempotencyKey({
      runId: 42,
      replanVersion: 0,
      plannedStepIndex: 2,
      stepId: 100,
      toolName: 'create_groups',
    });
    const key2 = buildIdempotencyKey({
      runId: 42,
      replanVersion: 0,
      plannedStepIndex: 2,
      stepId: 999,
      toolName: 'create_groups',
    });
    const replanKey = buildIdempotencyKey({
      runId: 42,
      replanVersion: 1,
      plannedStepIndex: 2,
      stepId: 999,
      toolName: 'create_groups',
    });

    assert.equal(key1, '42:r0:s2:create_groups');
    assert.equal(key1, key2);
    assert.equal(replanKey, '42:r1:s2:create_groups');
  });

  it('classifies recovery strategies and enforces expanded tool registry & approval gates', () => {
    const permEscalate = buildGeneralRecoveryProposal({
      error: { code: 'TOURNAMENT_LOCKED', message: 'Locked' },
      category: 'VALIDATION',
      failedStep: { tool_name: 'update_tournament' },
      tournamentContext: { tournament: { id: 1 } },
    });
    assert.equal(permEscalate.recoverable, false);

    const scheduleRecover = buildGeneralRecoveryProposal({
      error: { code: 'NO_GROUPS_FOUND', message: 'No groups' },
      category: 'VALIDATION',
      failedStep: { tool_name: 'generate_schedule' },
      tournamentContext: { tournament: { id: 1 } },
    });
    assert.equal(scheduleRecover.recoverable, true);
    assert.equal(scheduleRecover.strategy, 'CREATE_GROUPS_THEN_SCHEDULE');

    const tools = listTools();
    assert.equal(tools.length, 27);
    assert.equal(requiresHumanApproval('publish_tournament', {}, {}), true);
    assert.equal(requiresHumanApproval('verify_payment', {}, {}), true);
    assert.equal(requiresHumanApproval('resolve_dispute_case', {}, {}), true);
  });
});
