import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { parseJsonField } from '../tournaments/tournaments.service.js';
import { executeTool } from '../agent/toolRegistry.js';

let resumeRunCallback = null;

export function registerApprovalResumeHandler(handler) {
  resumeRunCallback = handler;
}

export async function createApprovalRequest(
  {
    organizationId,
    tournamentId = null,
    runId = null,
    stepId = null,
    actionType,
    title,
    description,
    reason = null,
    payload = {},
    evidence = null,
    impactSummary = null,
    riskLevel = 'MEDIUM',
    requestedByUserId = null,
  },
  io = null
) {
  const res = await query(
    `INSERT INTO approvals (
      organization_id, tournament_id, run_id, step_id, action_type, title, description,
      reason, payload_json, evidence_json, impact_summary, risk_level,
      status, requested_by_user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      organizationId,
      tournamentId,
      runId,
      stepId,
      actionType,
      title,
      description,
      reason,
      JSON.stringify(payload || {}),
      evidence ? JSON.stringify(evidence) : null,
      impactSummary,
      riskLevel,
      requestedByUserId,
    ]
  );

  const approval = {
    id: res.insertId,
    organization_id: organizationId,
    tournament_id: tournamentId,
    run_id: runId,
    action_type: actionType,
    title,
    description,
    reason,
    payload_json: payload,
    evidence_json: evidence,
    impact_summary: impactSummary,
    risk_level: riskLevel,
    status: 'PENDING',
    created_at: new Date().toISOString(),
  };

  if (io && tournamentId) {
    io.to(`tournament_${tournamentId}`).emit('approval:created', approval);
  }

  return approval;
}

export async function listApprovals(organizationId, statusFilter = null) {
  const conditions = ['a.organization_id = ?'];
  const params = [organizationId];

  if (statusFilter) {
    conditions.push('a.status = ?');
    params.push(String(statusFilter).toUpperCase());
  }

  const rows = await query(
    `SELECT
      a.*,
      t.name AS tournament_name,
      t.slug AS tournament_slug
    FROM approvals a
    LEFT JOIN tournaments t ON t.id = a.tournament_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY FIELD(a.status, 'PENDING', 'APPROVED', 'EDITED_APPROVED', 'REJECTED', 'EXPIRED'),
             a.created_at DESC`,
    params
  );

  return rows.map((row) => ({
    ...row,
    payload_json: parseJsonField(row.payload_json, {}),
    evidence_json: parseJsonField(row.evidence_json, null),
  }));
}

export async function decideApproval(
  approvalId,
  organizationId,
  userId,
  { decision, editedPayload = null, decisionNote = null } = {},
  io = null
) {
  const normalizedDecision = String(decision || '').toUpperCase().trim();
  const allowedDecisions = ['APPROVED', 'EDITED_APPROVED', 'REJECTED'];
  if (!allowedDecisions.includes(normalizedDecision)) {
    throw new AppError(
      400,
      'INVALID_APPROVAL_DECISION',
      `Decision must be one of: ${allowedDecisions.join(', ')}`
    );
  }

  const txResult = await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT * FROM approvals WHERE id = ? AND organization_id = ? FOR UPDATE`,
      [approvalId, organizationId]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'APPROVAL_NOT_FOUND', `Approval ${approvalId} not found`);
    }

    const approval = rows[0];
    if (approval.status !== 'PENDING') {
      throw new AppError(
        409,
        'ALREADY_DECIDED',
        `Approval #${approvalId} has already been decided (${approval.status}).`
      );
    }

    const originalPayload = parseJsonField(approval.payload_json, {});
    const finalPayload =
      normalizedDecision === 'EDITED_APPROVED' && editedPayload
        ? { ...originalPayload, ...editedPayload }
        : originalPayload;

    await conn.execute(
      `UPDATE approvals
       SET status = ?, payload_json = ?, decided_by_user_id = ?, decision_note = ?, decided_at = NOW()
       WHERE id = ?`,
      [
        normalizedDecision,
        JSON.stringify(finalPayload),
        userId || null,
        decisionNote || null,
        approvalId,
      ]
    );

    if (normalizedDecision === 'REJECTED' && approval.run_id) {
      await conn.execute(
        `UPDATE agent_runs
         SET status = 'CANCELLED', summary = ?, completed_at = NOW()
         WHERE id = ? AND status = 'WAITING_APPROVAL'`,
        [`Approval #${approvalId} (${approval.action_type}) was rejected by organizer.`, approval.run_id]
      );
    }

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
        event_type, message, metadata_json
      ) VALUES (?, ?, 'USER', ?, ?, ?, ?, ?)`,
      [
        organizationId,
        approval.tournament_id,
        userId || null,
        approval.run_id,
        normalizedDecision === 'REJECTED' ? 'APPROVAL_REJECTED' : 'APPROVAL_GRANTED',
        `Approval #${approvalId} (${approval.action_type}) marked ${normalizedDecision}.`,
        JSON.stringify({
          approvalId: Number(approvalId),
          decision: normalizedDecision,
          beforePayload: originalPayload,
          afterPayload: finalPayload,
        }),
      ]
    );

    return {
      approvalId: Number(approvalId),
      organizationId,
      tournamentId: approval.tournament_id,
      runId: approval.run_id,
      stepId: approval.step_id || originalPayload?.gateStepId || null,
      actionType: approval.action_type,
      decision: normalizedDecision,
      finalPayload,
    };
  });

  let executionResult = null;
  if (txResult.decision === 'APPROVED' || txResult.decision === 'EDITED_APPROVED') {
    const args = txResult.finalPayload?.args || txResult.finalPayload || {};
    const toolContext = {
      organizationId,
      tournamentId: txResult.tournamentId,
      userId,
      agentRunId: txResult.runId,
      io,
      approvedViaGate: true,
    };

    // Execute the gated tool if it's a registered tool action
    if (txResult.actionType && txResult.actionType !== 'VISION_RESULT_REVIEW') {
      executionResult = await executeTool(txResult.actionType, args, toolContext);
    }

    if (txResult.runId && resumeRunCallback) {
      await resumeRunCallback(txResult.runId, {
        approvalId: txResult.approvalId,
        actionType: txResult.actionType,
        args,
        stepId: txResult.stepId,
        executionResult,
        userId,
        io,
      });
    }
  }

  if (io && txResult.tournamentId) {
    io.to(`tournament_${txResult.tournamentId}`).emit('approval:decided', {
      ...txResult,
      executionResult,
    });
  }

  return {
    ...txResult,
    executionResult,
  };
}
