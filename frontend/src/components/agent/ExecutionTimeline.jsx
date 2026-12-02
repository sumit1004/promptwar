import { useState } from 'react';
import { ChevronDown, ChevronRight, Clock, ShieldAlert, Terminal } from 'lucide-react';

function statusBadgeClass(status) {
  switch (status) {
    case 'COMPLETED':
    case 'SUCCESS':
      return 'badge-success';
    case 'WAITING':
    case 'WAITING_APPROVAL':
    case 'NEEDS_CLARIFICATION':
      return 'badge-warning';
    case 'FAILED':
    case 'CANCELLED':
      return 'badge-danger';
    case 'RUNNING':
      return 'badge-primary';
    default:
      return 'badge-neutral';
  }
}

export default function ExecutionTimeline({ runData, onSubmitClarification }) {
  const [expandedSteps, setExpandedSteps] = useState({});
  const [clarificationText, setClarificationText] = useState('');

  if (!runData || !runData.run) {
    return (
      <div className="card">
        <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
          No active agent run selected. Enter a goal above or trigger a disruption simulation to inspect live execution steps.
        </p>
      </div>
    );
  }

  const { run, steps = [], executions = [] } = runData;
  const execByStepId = new Map(executions.map((ex) => [ex.step_id, ex]));

  const toggleStep = (stepId) => {
    setExpandedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  };

  const handleClarify = (e) => {
    e.preventDefault();
    if (!clarificationText.trim() || !onSubmitClarification) return;
    onSubmitClarification(`${run.goal} — Clarification: ${clarificationText.trim()}`);
    setClarificationText('');
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Terminal size={17} color="var(--accent-primary)" />
            <h2 className="card-title">Execution Timeline — Run #{run.id}</h2>
          </div>
          <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            Goal: {run.goal}
          </p>
        </div>
        <span className={`badge ${statusBadgeClass(run.status)}`}>{run.status}</span>
      </div>

      {run.status === 'NEEDS_CLARIFICATION' && (
        <div className="alert alert-warning" style={{ marginBottom: 'var(--space-4)' }}>
          <div style={{ fontWeight: 600, marginBottom: '0.4rem' }}>
            Agent Clarification Required: {run.summary}
          </div>
          <form onSubmit={handleClarify} style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <input
              type="text"
              className="input"
              placeholder="Provide missing detail..."
              value={clarificationText}
              onChange={(e) => setClarificationText(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Resume
            </button>
          </form>
        </div>
      )}

      {run.error_message && (
        <div className="alert alert-danger" style={{ marginBottom: 'var(--space-4)' }}>
          {run.error_message}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        {steps.map((step) => {
          const exec = execByStepId.get(step.id);
          const isExpanded = Boolean(expandedSteps[step.id]);

          return (
            <div
              key={step.id}
              style={{
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-elevated)',
                padding: 'var(--space-4)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 'var(--space-3)',
                  cursor: exec ? 'pointer' : 'default',
                }}
                onClick={() => exec && toggleStep(step.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                  <span className="badge badge-info mono">
                    #{step.step_index} · {step.phase}
                  </span>
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 500 }}>
                    {step.thought_summary}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  {exec?.duration_ms !== undefined && exec?.duration_ms !== null && (
                    <span className="badge badge-neutral mono">
                      <Clock size={12} />
                      {exec.duration_ms}ms
                    </span>
                  )}
                  <span className={`badge ${statusBadgeClass(step.status)}`}>{step.status}</span>
                  {exec && (isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                </div>
              </div>

              {step.phase === 'APPROVAL_GATE' && step.status === 'WAITING' && (
                <div
                  style={{
                    marginTop: 'var(--space-2)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: 'var(--text-xs)',
                    color: '#fcd34d',
                  }}
                >
                  <ShieldAlert size={14} />
                  Awaiting organizer decision in the Approvals Inbox.
                </div>
              )}

              {exec && isExpanded && (
                <div className="grid-2" style={{ marginTop: 'var(--space-3)' }}>
                  <div>
                    <div className="form-label" style={{ marginBottom: '0.25rem' }}>
                      Tool Input ({exec.tool_name})
                    </div>
                    <pre className="code-block">
                      {JSON.stringify(
                        typeof exec.input_json === 'string'
                          ? JSON.parse(exec.input_json)
                          : exec.input_json,
                        null,
                        2
                      )}
                    </pre>
                  </div>
                  <div>
                    <div className="form-label" style={{ marginBottom: '0.25rem' }}>
                      Tool Output ({exec.status})
                    </div>
                    <pre className="code-block">
                      {JSON.stringify(
                        typeof exec.output_json === 'string'
                          ? JSON.parse(exec.output_json)
                          : exec.output_json,
                        null,
                        2
                      )}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
