import { useState } from 'react';
import { Check, Edit3, ShieldAlert, X } from 'lucide-react';

function riskBadge(riskLevel) {
  if (riskLevel === 'HIGH') return 'badge-danger';
  if (riskLevel === 'MEDIUM') return 'badge-warning';
  return 'badge-info';
}

function statusBadge(status) {
  if (status === 'APPROVED' || status === 'EDITED_APPROVED') return 'badge-success';
  if (status === 'REJECTED') return 'badge-danger';
  if (status === 'PENDING') return 'badge-warning';
  return 'badge-neutral';
}

export default function ApprovalCard({ approval, onDecide }) {
  const [editing, setEditing] = useState(false);
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(approval.payload_json?.args || approval.payload_json || {}, null, 2)
  );
  const [parseError, setParseError] = useState('');
  const [busy, setBusy] = useState(false);

  const isPending = approval.status === 'PENDING';

  const handleDecision = async (decision) => {
    setParseError('');
    let editedPayload = null;
    if (decision === 'EDITED_APPROVED') {
      try {
        const parsed = JSON.parse(payloadText);
        editedPayload = approval.payload_json?.args ? { args: parsed } : parsed;
      } catch (err) {
        setParseError(`Invalid JSON: ${err.message}`);
        return;
      }
    }

    setBusy(true);
    try {
      await onDecide(approval.id, { decision, editedPayload });
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <span className="badge badge-primary mono">{approval.action_type}</span>
          <span className={`badge ${riskBadge(approval.risk_level)}`}>{approval.risk_level} RISK</span>
          {approval.tournament_name && (
            <span className="badge badge-neutral">{approval.tournament_name}</span>
          )}
        </div>
        <span className={`badge ${statusBadge(approval.status)}`}>{approval.status}</span>
      </div>

      <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 600, marginBottom: '0.35rem' }}>
        {approval.title}
      </h3>
      <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginBottom: 'var(--space-3)' }}>
        {approval.description}
      </p>

      {approval.reason && (
        <div className="alert alert-info" style={{ marginBottom: 'var(--space-3)' }}>
          <strong>Reason:</strong> {approval.reason}
        </div>
      )}

      {approval.impact_summary && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            fontSize: 'var(--text-sm)',
            color: '#fcd34d',
            marginBottom: 'var(--space-3)',
          }}
        >
          <ShieldAlert size={15} />
          <span>Impact: {approval.impact_summary}</span>
        </div>
      )}

      {approval.evidence_json && (
        <div style={{ marginBottom: 'var(--space-3)' }}>
          <div className="form-label" style={{ marginBottom: '0.25rem' }}>
            Evidence &amp; Before/After Diff Preview
          </div>
          <pre className="code-block">{JSON.stringify(approval.evidence_json, null, 2)}</pre>
        </div>
      )}

      {editing ? (
        <div style={{ marginBottom: 'var(--space-3)' }}>
          <div className="form-label" style={{ marginBottom: '0.25rem' }}>
            Edit Proposed Payload (JSON)
          </div>
          <textarea
            className="textarea mono"
            rows={8}
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
          />
          {parseError && (
            <div className="alert alert-danger" style={{ marginTop: 'var(--space-2)' }}>
              {parseError}
            </div>
          )}
        </div>
      ) : (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <div className="form-label" style={{ marginBottom: '0.25rem' }}>
            Proposed Payload
          </div>
          <pre className="code-block">
            {JSON.stringify(approval.payload_json?.args || approval.payload_json || {}, null, 2)}
          </pre>
        </div>
      )}

      {isPending && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
          {!editing ? (
            <>
              <button
                type="button"
                className="btn btn-success"
                disabled={busy}
                onClick={() => handleDecision('APPROVED')}
              >
                <Check size={15} />
                Approve &amp; Execute
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                <Edit3 size={15} />
                Edit Payload &amp; Approve
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => handleDecision('REJECTED')}
              >
                <X size={15} />
                Reject
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => handleDecision('EDITED_APPROVED')}
              >
                <Check size={15} />
                Save Edits &amp; Approve
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setParseError('');
                }}
              >
                Cancel
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
