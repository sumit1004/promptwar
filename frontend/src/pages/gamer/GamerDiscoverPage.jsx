import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from '../../services/api.js';

export default function GamerDiscoverPage() {
  const [tournaments, setTournaments] = useState([]);
  const [search, setSearch] = useState('');
  const [gameFilter, setGameFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const loadTournaments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (gameFilter) params.set('gameTitle', gameFilter);
      const data = await api.get(`/api/gamer/tournaments?${params.toString()}`);
      setTournaments(data?.tournaments || []);
    } finally {
      setLoading(false);
    }
  }, [search, gameFilter]);

  useEffect(() => {
    loadTournaments();
  }, [loadTournaments]);

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Discover Tournaments</h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Browse public EvoQ tournaments, rules, entry fees, and prize pools
        </p>
      </div>

      <div className="card" style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder="Search tournaments..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="select" style={{ width: 180 }} value={gameFilter} onChange={(e) => setGameFilter(e.target.value)}>
          <option value="">All Games</option>
          <option value="BGMI">BGMI</option>
          <option value="Free Fire">Free Fire</option>
          <option value="VALORANT">VALORANT</option>
        </select>
        <button className="btn btn-primary btn-sm" onClick={loadTournaments}>
          <Search size={14} />
          Filter
        </button>
      </div>

      {loading ? (
        <div className="card">Loading tournaments...</div>
      ) : tournaments.length === 0 ? (
        <div className="card">No tournaments matched your filters.</div>
      ) : (
        <div className="grid-2">
          {tournaments.map((t) => (
            <div key={t.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t.name}</h2>
                <span className="badge badge-warning">{t.status}</span>
              </div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                Hosted by {t.organization_name} · {t.game_title} · {t.format}
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <span className="badge badge-info">{t.active_teams_count}/{t.max_teams} Teams</span>
                <span className="badge badge-neutral">
                  Entry: {Number(t.entry_fee || 0) > 0 ? `${t.currency} ${t.entry_fee}` : 'FREE'}
                </span>
                <span className="badge badge-success">
                  Prize: {t.currency} {Number(t.prize_pool || 0).toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                <Link to={`/t/${t.slug}`} className="btn btn-secondary btn-sm">View Details</Link>
                <Link to={`/t/${t.slug}/register`} className="btn btn-primary btn-sm">Register Squad</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
