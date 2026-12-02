import { useCallback, useEffect, useState } from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import { Copy, Download, Radio, ShieldAlert, Trophy } from 'lucide-react';
import { api } from '../services/api.js';

export default function LeaderboardAndAnalyticsPage() {
  const { id } = useParams();
  const { tournamentContext } = useOutletContext();

  const [standings, setStandings] = useState([]);
  const [latestPublished, setLatestPublished] = useState(null);
  const [preparedSnapshotId, setPreparedSnapshotId] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [disputes, setDisputes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [lbRes, anRes, dispRes] = await Promise.all([
        api.get(`/api/tournaments/${id}/leaderboard`),
        api.get(`/api/tournaments/${id}/analytics`),
        api.get(`/api/tournaments/${id}/disputes`),
      ]);
      setStandings(lbRes?.live?.standings || []);
      setLatestPublished(lbRes?.latestPublished || null);
      setAnalytics(anRes || null);
      setDisputes(dispRes?.disputes || []);
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Failed to load leaderboard data' });
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePrepare = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const snap = await api.post(`/api/tournaments/${id}/leaderboard/prepare`);
      setPreparedSnapshotId(snap.snapshotId);
      setStandings(snap.standings || []);
      setFeedback({ kind: 'success', message: `Prepared snapshot #${snap.snapshotId} for publishing.` });
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Prepare failed' });
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      let snapId = preparedSnapshotId;
      if (!snapId) {
        const snap = await api.post(`/api/tournaments/${id}/leaderboard/prepare`);
        snapId = snap.snapshotId;
      }
      await api.post(`/api/tournaments/${id}/leaderboard/${snapId}/publish`);
      setPreparedSnapshotId(null);
      setFeedback({ kind: 'success', message: `Published snapshot #${snapId} live to OBS overlay & Public Hub!` });
      await loadData();
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Publish failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveDispute = async (disputeId) => {
    setBusy(true);
    try {
      await api.post(`/api/disputes/${disputeId}/resolve`, {
        status: 'RESOLVED',
        resolutionNote: 'Resolved by organizer after reviewing match evidence.',
      });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Rank', 'Team', 'Tag', 'Matches', 'Placement Pts', 'Kill Pts', 'Total Pts'];
    const lines = [
      header.join(','),
      ...standings.map((s) =>
        [
          s.rank,
          `"${String(s.team_name).replace(/"/g, '""')}"`,
          s.team_tag || '',
          s.matches_played,
          s.placement_points,
          s.kill_points,
          s.total_points,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tournament-${id}-standings.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const overlayUrl = tournamentContext?.tournament?.overlay_token
    ? `${window.location.origin}/overlay/${tournamentContext.tournament.overlay_token}`
    : '';

  return (
    <>
      {analytics && (
        <div className="grid-kpi" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <div className="card">
            <div className="kpi-label">Approved / Waitlist</div>
            <div className="kpi-value">
              {analytics.registrationFunnel?.approved ?? 0} / {analytics.registrationFunnel?.waitlisted ?? 0}
            </div>
          </div>
          <div className="card">
            <div className="kpi-label">Match Completion</div>
            <div className="kpi-value">{analytics.matches?.completionRatePct ?? 0}%</div>
          </div>
          <div className="card">
            <div className="kpi-label">Total Eliminations</div>
            <div className="kpi-value">{analytics.combat?.totalEliminations ?? 0}</div>
          </div>
          <div className="card">
            <div className="kpi-label">Agent Runs / Approvals</div>
            <div className="kpi-value">
              {analytics.agentGovernance?.totalRuns ?? 0} / {analytics.agentGovernance?.approvedActions ?? 0}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Trophy size={17} color="var(--status-warning)" />
            <h2 className="card-title">Live Standings</h2>
            {latestPublished && (
              <span className="badge badge-success">
                <Radio size={12} />
                Published #{latestPublished.id}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <button className="btn btn-secondary btn-sm" disabled={busy} onClick={handlePrepare}>
              Prepare Snapshot
            </button>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={handlePublish}>
              Publish Live Leaderboard
            </button>
            <button className="btn btn-ghost btn-sm" onClick={handleExportCsv} disabled={standings.length === 0}>
              <Download size={14} />
              CSV
            </button>
          </div>
        </div>

        {overlayUrl && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 'var(--space-2)',
              padding: 'var(--space-3)',
              backgroundColor: 'var(--bg-elevated)',
              borderRadius: 'var(--radius-md)',
              marginBottom: 'var(--space-4)',
              fontSize: 'var(--text-xs)',
            }}
          >
            <span className="mono">OBS 1920x1080 Browser Source: {overlayUrl}</span>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => navigator.clipboard?.writeText(overlayUrl)}
            >
              <Copy size={13} />
              Copy URL
            </button>
          </div>
        )}

        {feedback && (
          <div
            className={`alert ${feedback.kind === 'danger' ? 'alert-danger' : 'alert-success'}`}
            style={{ marginBottom: 'var(--space-4)' }}
          >
            {feedback.message}
          </div>
        )}

        {standings.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
            No confirmed match scores yet. Confirm a match submission in the Vision Scoreboard Audit tab to populate standings.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Team</th>
                  <th>Tag</th>
                  <th>Matches</th>
                  <th>Placement Pts</th>
                  <th>Kill Pts</th>
                  <th>Total Pts</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((row) => (
                  <tr key={row.team_id}>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      #{row.rank}
                    </td>
                    <td style={{ fontWeight: 600 }}>{row.team_name}</td>
                    <td className="mono">{row.team_tag || '—'}</td>
                    <td className="mono">{row.matches_played}</td>
                    <td className="mono">{row.placement_points}</td>
                    <td className="mono">{row.kill_points}</td>
                    <td className="mono" style={{ fontWeight: 700, color: '#6ee7b7' }}>
                      {row.total_points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <ShieldAlert size={17} color="var(--status-danger)" />
            <h2 className="card-title">Disputes ({disputes.length})</h2>
          </div>
        </div>

        {disputes.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
            No open or historical disputes for this tournament.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            {disputes.map((d) => (
              <div
                key={d.id}
                style={{
                  padding: 'var(--space-4)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--bg-elevated)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 'var(--space-3)',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ display: 'flex', gap: 'var(--space-2)', marginBottom: '0.3rem' }}>
                    <span className="badge badge-danger">{d.category}</span>
                    <span className="badge badge-warning">{d.status}</span>
                  </div>
                  <div style={{ fontWeight: 600 }}>{d.summary}</div>
                  {d.ai_evidence_summary && (
                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                      AI Evidence: {d.ai_evidence_summary}
                    </div>
                  )}
                </div>
                {d.status !== 'RESOLVED' && (
                  <button
                    className="btn btn-success btn-sm"
                    disabled={busy}
                    onClick={() => handleResolveDispute(d.id)}
                  >
                    Resolve Dispute
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
