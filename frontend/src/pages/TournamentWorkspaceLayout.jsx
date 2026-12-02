import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useParams } from 'react-router-dom';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { api } from '../services/api.js';

const NEXT_STATUS_MAP = {
  DRAFT: 'PUBLISHED',
  PUBLISHED: 'REGISTRATION_OPEN',
  REGISTRATION_OPEN: 'REGISTRATION_CLOSED',
  REGISTRATION_CLOSED: 'READY',
  READY: 'LIVE',
  LIVE: 'COMPLETED',
  COMPLETED: 'ARCHIVED',
  ARCHIVED: null,
};

export default function TournamentWorkspaceLayout() {
  const { id } = useParams();
  const [context, setContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [transitioning, setTransitioning] = useState(false);

  const loadContext = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get(`/api/tournaments/${id}`);
      setContext(data);
    } catch (err) {
      setError(err.message || 'Failed to load tournament');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const handleTransition = async (targetStatus) => {
    setTransitioning(true);
    setError('');
    try {
      await api.post(`/api/tournaments/${id}/transition`, { targetStatus });
      await loadContext();
    } catch (err) {
      setError(err.message || 'Transition failed');
    } finally {
      setTransitioning(false);
    }
  };

  if (loading && !context) {
    return (
      <div className="card">
        <p style={{ color: 'var(--text-secondary)' }}>Loading tournament workspace...</p>
      </div>
    );
  }

  if (error && !context) {
    return <div className="alert alert-danger">{error}</div>;
  }

  const tournament = context?.tournament;
  const nextStatus = NEXT_STATUS_MAP[tournament?.status];

  return (
    <>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 'var(--text-xl)', fontWeight: 700 }}>{tournament?.name}</h1>
              <span className="badge badge-warning">{tournament?.status}</span>
            </div>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
              {tournament?.game_title} · {tournament?.format} · {context?.counts?.activeTeams ?? 0}/{tournament?.max_teams} Active Teams · {context?.counts?.waitlistedTeams ?? 0} Waitlisted
            </p>
          </div>

          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            {nextStatus && (
              <button
                className="btn btn-primary btn-sm"
                disabled={transitioning}
                onClick={() => handleTransition(nextStatus)}
              >
                <ArrowRight size={14} />
                {transitioning ? 'Updating...' : `Advance to ${nextStatus}`}
              </button>
            )}
            {tournament?.overlay_token && (
              <NavLink
                to={`/overlay/${tournament.overlay_token}`}
                target="_blank"
                className="btn btn-secondary btn-sm"
              >
                <ExternalLink size={14} />
                OBS Overlay
              </NavLink>
            )}
          </div>
        </div>

        {error && (
          <div className="alert alert-danger" style={{ marginTop: 'var(--space-3)' }}>
            {error}
          </div>
        )}

        <div className="tabs" style={{ marginTop: 'var(--space-4)' }}>
          <NavLink to={`/app/tournaments/${id}`} end className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
            Registrations &amp; Import
          </NavLink>
          <NavLink to={`/app/tournaments/${id}/structure`} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
            Teams, Groups &amp; Schedule
          </NavLink>
          <NavLink to={`/app/tournaments/${id}/vision`} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
            Vision Scoreboard Audit
          </NavLink>
          <NavLink to={`/app/tournaments/${id}/leaderboard`} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
            Leaderboard, Analytics &amp; Disputes
          </NavLink>
        </div>
      </div>

      <Outlet context={{ tournamentContext: context, refreshTournamentContext: loadContext }} />
    </>
  );
}
