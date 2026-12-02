import { useEffect, useState } from 'react';
import { Trophy, Users, CheckSquare, Clock, RefreshCw } from 'lucide-react';
import { api } from '../services/api.js';

export default function CommandCenterPage() {
  const [orgData, setOrgData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCurrentOrg = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get('/api/organizations/current');
      setOrgData(data);
    } catch (err) {
      setError(err.message || 'Failed to load organization overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCurrentOrg();
  }, []);

  if (loading) {
    return (
      <div className="card">
        <p style={{ color: 'var(--text-secondary)' }}>Loading control room telemetry...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert-danger" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{error}</span>
        <button className="btn btn-secondary btn-sm" onClick={loadCurrentOrg}>
          Retry
        </button>
      </div>
    );
  }

  const { organization, stats, tournaments } = orgData || {};

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-4)' }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Command Center</h1>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            Operational overview for <strong>{organization?.name}</strong> ({organization?.plan} Plan)
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={loadCurrentOrg}>
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      <div className="grid-kpi">
        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Trophy size={14} color="var(--accent-primary)" />
            Tournaments
          </div>
          <div className="kpi-value">{stats?.tournamentsCount ?? 0}</div>
        </div>

        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Users size={14} color="var(--status-success)" />
            Active Teams
          </div>
          <div className="kpi-value">{stats?.activeTeamsCount ?? 0}</div>
        </div>

        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Clock size={14} color="var(--status-warning)" />
            Waitlisted Teams
          </div>
          <div className="kpi-value">{stats?.waitlistedRegistrationsCount ?? 0}</div>
        </div>

        <div className="card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <CheckSquare size={14} color="var(--status-info)" />
            Pending Approvals
          </div>
          <div className="kpi-value">{stats?.pendingApprovalsCount ?? 0}</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Active &amp; Recent Tournaments</h2>
          <span className="badge badge-info">{tournaments?.length || 0} loaded</span>
        </div>

        {!tournaments || tournaments.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
            No tournaments found in this organization. Use &ldquo;Reset Demo Data&rdquo; in the topbar to load the seeded BGMI Campus Masters tournament.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Tournament</th>
                  <th>Game / Format</th>
                  <th>Capacity</th>
                  <th>Prize Pool</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tournaments.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.name}</div>
                      <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                        /{t.slug}
                      </div>
                    </td>
                    <td>
                      {t.game_title} · {t.format}
                    </td>
                    <td>
                      {t.max_teams} teams ({t.team_size}v{t.team_size})
                    </td>
                    <td className="mono">
                      {t.currency} {Number(t.prize_pool).toLocaleString()}
                    </td>
                    <td>
                      <span className="badge badge-warning">{t.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
