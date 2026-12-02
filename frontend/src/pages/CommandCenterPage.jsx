import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, CheckSquare, ShieldAlert, Trophy, Users } from 'lucide-react';
import { api } from '../services/api.js';
import { useAgentRun } from '../hooks/useAgentRun.js';
import CommandBar from '../components/agent/CommandBar.jsx';
import DisruptionSimulator from '../components/agent/DisruptionSimulator.jsx';
import ExecutionTimeline from '../components/agent/ExecutionTimeline.jsx';

export default function CommandCenterPage() {
  const [orgData, setOrgData] = useState(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState(null);
  const [openDisputesCount, setOpenDisputesCount] = useState(0);
  const [recentRuns, setRecentRuns] = useState([]);
  const [loading, setLoading] = useState(true);

  const { runData, loading: agentBusy, startRun, fetchRun } = useAgentRun(null, selectedTournamentId);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [orgRes, runsRes] = await Promise.all([
        api.get('/api/organizations/current'),
        api.get('/api/agent/runs'),
      ]);
      setOrgData(orgRes);
      const runsList = runsRes?.runs || [];
      setRecentRuns(runsList);

      const firstTournamentId = orgRes?.tournaments?.[0]?.id || null;
      const targetId = selectedTournamentId || firstTournamentId;
      if (targetId && !selectedTournamentId) {
        setSelectedTournamentId(targetId);
      }

      if (targetId) {
        try {
          const dispRes = await api.get(`/api/tournaments/${targetId}/disputes?status=OPEN`);
          setOpenDisputesCount(dispRes?.disputes?.length || 0);
        } catch {
          setOpenDisputesCount(0);
        }
      }

      if (runsList.length > 0 && !runData) {
        fetchRun(runsList[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTournamentId, runData, fetchRun]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleRunGoal = async (goal) => {
    await startRun({ goal, targetTournamentId: selectedTournamentId });
    loadWorkspace();
  };

  const handleDisruptionComplete = (_type, data) => {
    if (data?.agentRun?.run?.id) {
      fetchRun(data.agentRun.run.id);
    }
    loadWorkspace();
  };

  const agentStatus = runData?.run?.status || 'IDLE';
  const stats = orgData?.stats || {};
  const tournaments = orgData?.tournaments || [];

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Command Center</h1>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Autonomous operations control room for <strong>{orgData?.organization?.name || 'Workspace'}</strong>
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <span className={`badge ${agentStatus === 'WAITING_APPROVAL' ? 'badge-warning' : agentStatus === 'COMPLETED' ? 'badge-success' : 'badge-info'}`}>
            <Bot size={13} />
            Agent: {agentStatus}
          </span>
          <Link to="/app/agent" className="btn btn-secondary btn-sm">
            Open Full Agent Console
          </Link>
        </div>
      </div>

      <div className="grid-kpi">
        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Trophy size={14} color="var(--accent-primary)" />
            Active Tournaments
          </div>
          <div className="kpi-value">{loading ? '—' : stats.tournamentsCount ?? 0}</div>
        </div>

        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Users size={14} color="var(--status-success)" />
            Valid Active Teams
          </div>
          <div className="kpi-value">{loading ? '—' : stats.activeTeamsCount ?? 0}</div>
        </div>

        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <CheckSquare size={14} color="var(--status-warning)" />
            Pending Approvals
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="kpi-value">{loading ? '—' : stats.pendingApprovalsCount ?? 0}</div>
            {(stats.pendingApprovalsCount ?? 0) > 0 && (
              <Link to="/app/approvals" className="badge badge-warning">
                Review
              </Link>
            )}
          </div>
        </div>

        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <ShieldAlert size={14} color="var(--status-danger)" />
            Open Disputes
          </div>
          <div className="kpi-value">{loading ? '—' : openDisputesCount}</div>
        </div>

        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Bot size={14} color="var(--status-info)" />
            Waitlisted Teams
          </div>
          <div className="kpi-value">{loading ? '—' : stats.waitlistedRegistrationsCount ?? 0}</div>
        </div>
      </div>

      <CommandBar
        tournaments={tournaments}
        selectedTournamentId={selectedTournamentId}
        onSelectTournament={setSelectedTournamentId}
        onRunGoal={handleRunGoal}
        running={agentBusy}
      />

      <DisruptionSimulator onDisruptionComplete={handleDisruptionComplete} />

      <ExecutionTimeline runData={runData} onSubmitClarification={handleRunGoal} />

      {recentRuns.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Recent Agent Runs</h2>
            <span className="badge badge-neutral">{recentRuns.length} runs</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Goal</th>
                  <th>Trigger</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.slice(0, 8).map((r) => (
                  <tr key={r.id}>
                    <td className="mono">#{r.id}</td>
                    <td>{r.goal}</td>
                    <td>
                      <span className="badge badge-neutral">{r.trigger_type}</span>
                    </td>
                    <td>
                      <span className="badge badge-info">{r.status}</span>
                    </td>
                    <td>
                      <Link to={`/app/agent/runs/${r.id}`} className="btn btn-secondary btn-sm">
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
