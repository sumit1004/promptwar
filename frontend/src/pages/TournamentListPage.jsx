import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Plus, Trophy } from 'lucide-react';
import { api } from '../services/api.js';

export default function TournamentListPage() {
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/api/tournaments')
      .then((data) => setTournaments(data?.tournaments || []))
      .catch((err) => setError(err.message || 'Failed to load tournaments'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Tournaments</h1>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Manage rosters, groups, match schedules, AI Vision scoring, and OBS overlays
          </p>
        </div>

        <Link to="/app/tournaments/new" className="btn btn-primary">
          <Plus size={16} />
          Create Tournament
        </Link>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <div className="card">
          <p style={{ color: 'var(--text-secondary)' }}>Loading tournaments...</p>
        </div>
      ) : tournaments.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
          <Trophy size={32} color="var(--text-muted)" style={{ marginBottom: '0.5rem' }} />
          <p style={{ color: 'var(--text-secondary)', marginBottom: 'var(--space-4)' }}>
            No tournaments created yet.
          </p>
          <Link to="/app/tournaments/new" className="btn btn-primary">
            Create First Tournament
          </Link>
        </div>
      ) : (
        <div className="grid-2">
          {tournaments.map((t) => (
            <div key={t.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t.name}</h2>
                  <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                    /{t.slug}
                  </div>
                </div>
                <span className="badge badge-warning">{t.status}</span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                <span className="badge badge-neutral">{t.game_title}</span>
                <span className="badge badge-neutral">{t.format}</span>
                <span className="badge badge-info">
                  {t.active_teams_count ?? 0} / {t.max_teams} Teams
                </span>
                <span className="badge badge-neutral">
                  {t.currency} {Number(t.prize_pool || 0).toLocaleString()}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
                <Link to={`/app/tournaments/${t.id}`} className="btn btn-primary btn-sm">
                  Open Workspace
                </Link>
                <Link to={`/t/${t.slug}`} target="_blank" className="btn btn-secondary btn-sm">
                  <ExternalLink size={14} />
                  Public Hub
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
