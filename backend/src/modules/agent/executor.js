import { query } from '../../db/pool.js';
import { executeTool } from './toolRegistry.js';
import { classifyError } from './recovery.js';

/**
 * Executes a single tool step with idempotency tracking and transient retry (max 2 retries).
 */
export async function executeStepWithRetry({
  runId,
  stepId,
  toolName,
  args,
  context,
  maxRetries = 2,
}) {
  const idempotencyKey = `${runId}:${stepId}:${toolName}`;

  const existing = await query(
    `SELECT status, output_json FROM tool_executions
     WHERE run_id = ? AND idempotency_key = ? LIMIT 1`,
    [runId, idempotencyKey]
  );

  if (existing.length > 0 && existing[0].status === 'SUCCESS') {
    const cachedOutput =
      typeof existing[0].output_json === 'string'
        ? JSON.parse(existing[0].output_json)
        : existing[0].output_json;
    return { output: cachedOutput, fromCache: true };
  }

  let attempt = 0;
  let lastError = null;
  const startedAt = Date.now();

  while (attempt <= maxRetries) {
    try {
      const output = await executeTool(toolName, args, context);
      const durationMs = Date.now() - startedAt;

      await query(
        `INSERT INTO tool_executions (
          run_id, step_id, idempotency_key, tool_name, input_json, output_json, status, duration_ms
        ) VALUES (?, ?, ?, ?, ?, ?, 'SUCCESS', ?)
        ON DUPLICATE KEY UPDATE
          output_json = VALUES(output_json),
          status = 'SUCCESS',
          duration_ms = VALUES(duration_ms)`,
        [
          runId,
          stepId,
          idempotencyKey,
          toolName,
          JSON.stringify(args || {}),
          JSON.stringify(output ?? null),
          durationMs,
        ]
      );

      return { output, fromCache: false, durationMs };
    } catch (err) {
      lastError = err;
      const category = classifyError(err);
      if (category === 'RETRYABLE' && attempt < maxRetries) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
        continue;
      }
      break;
    }
  }

  const durationMs = Date.now() - startedAt;
  await query(
    `INSERT INTO tool_executions (
      run_id, step_id, idempotency_key, tool_name, input_json, output_json, status, duration_ms
    ) VALUES (?, ?, ?, ?, ?, ?, 'FAILED', ?)
    ON DUPLICATE KEY UPDATE
      output_json = VALUES(output_json),
      status = 'FAILED',
      duration_ms = VALUES(duration_ms)`,
    [
      runId,
      stepId,
      idempotencyKey,
      toolName,
      JSON.stringify(args || {}),
      JSON.stringify({
        code: lastError?.code || 'TOOL_EXECUTION_FAILED',
        message: lastError?.message || 'Tool execution failed',
      }),
      durationMs,
    ]
  );

  throw lastError;
}
