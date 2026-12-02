import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bot, XCircle } from 'lucide-react';
import { api } from '../services/api.js';
import { useAgentRun } from '../hooks/useAgentRun.js';
import CommandBar from '../components/agent/CommandBar.jsx';
import ExecutionTimeline from '../components/agent/ExecutionTimeline.jsx';

export default function AgentConsolePage() {
  const { id: routeRunId } = useParams();
  const [tournaments, setTournaments] = useState([]);
  const [runs, setRuns] = useState([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState(null);

  const { runData, loading, startRun, cancelRun, fetchRun } = useAgentRun(
    routeRunId ? Number(routeRunId) : null,
    selectedTournamentId
  );

  const loadData = async () => {
    const [tRes, rRes] = await Promise.all([
      api.get('/api/tournaments'),
      api.get('/api/agent/runs'),
    ]);
    const tList = tRes?.tournaments || [];
    setTournaments(tList);
    setRuns(rRes?.runs || []);
    if (!selectedTournamentId && tList.length > 0) {
      setSelectedTournamentId(tList[0].id);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRunGoal = async (goal) => {
    await startRun({ goal, targetTournamentId: selectedTournamentId });
    loadData();
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Agent Console</h1>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Bounded 16-tool Gemini orchestrator with live Socket.IO step telemetry
          </p>
        </div>

        {runData?.run?.status === 'RUNNING' && (
          <button className="btn btn-danger btn-sm" onClick={cancelRun}>
            <XCircle size={14} />
            Cancel Run
          </button>
        )}
      </div>

      <CommandBar
        tournaments={tournaments}
        selectedTournamentId={selectedTournamentId}
        onSelectTournament={setSelectedTournamentId}
        onRunGoal={handleRunGoal}
        running={loading}
      />

      <div className="split-grid">
        <div>
          <ExecutionTimeline runData={runData} onSubmitClarification={handleRunGoal} />
        </div>

        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              <Bot size={16} color="var(--accent-primary)" />
              <h2 className="card-title">Run History</h2>
            </div>
            <span className="badge badge-neutral">{runs.length}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            {runs.map((r) => (
              <Link
                key={r.id}
                to={`/app/agent/runs/${r.id}`}
                onClick={() => fetchRun(r.id)}
                style={{
                  padding: 'var(--space-3)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor:
                    Number(runData?.run?.id) === Number(r.id)
                      ? 'var(--accent-primary-soft)'
                      : 'var(--bg-elevated)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 'var(--space-2)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                    Run #{r.id} · {r.trigger_type}
                  </div>
                  <div
                    style={{
                      fontSize: 'var(--text-sm)',
                      fontWeight: 500,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {r.goal}
                  </div>
                </div>
                <span className="badge badge-info">{r.status}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
