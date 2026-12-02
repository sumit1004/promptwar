import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, Trophy, Users } from 'lucide-react';
import { api } from '../services/api.js';
import { PublicNavbar } from './LandingPage.jsx';

export default function PublicEventPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get(`/api/public/tournaments/${slug}`)
      .then((res) => setData(res))
      .catch((err) => setError(err.message || 'Tournament not found'))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-canvas)' }}>
      <PublicNavbar />
      <main className="public-container">
        {loading ? (
          <div className="card">Loading tournament hub...</div>
        ) : error ? (
          <div className="alert alert-danger">{error}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginBottom: '0.4rem' }}>
                    <span className="badge badge-info">{data.tournament.game_title}</span>
                    <span className="badge badge-warning">{data.tournament.status}</span>
                  </div>
                  <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>{data.tournament.name}</h1>
                  <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginTop: '0.25rem' }}>
                    Hosted by {data.tournament.organization_name} · Prize Pool: {data.tournament.currency}{' '}
                    {Number(data.tournament.prize_pool || 0).toLocaleString()}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
                  <Link to={`/t/${slug}/register`} className="btn btn-primary">
                    <Users size={15} />
                    Register Squad
                  </Link>
                  <Link to={`/t/${slug}/leaderboard`} className="btn btn-secondary">
                    <Trophy size={15} />
                    Live Standings
                  </Link>
                </div>
              </div>
            </div>

            {data.groups?.length > 0 && (
              <div className="grid-3">
                {data.groups.map((g) => (
                  <div key={g.id} className="card">
                    <div className="card-header">
                      <h2 className="card-title">{g.name}</h2>
                      <span className="badge badge-neutral">{g.teams?.length || 0} Teams</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: 'var(--text-xs)' }}>
                      {(g.teams || []).map((t) => (
                        <div key={t.team_id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>
                            #{t.slot_number} {t.team_name}
                          </span>
                          <span className="mono" style={{ color: 'var(--text-muted)' }}>
                            {t.team_tag}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {data.matches?.length > 0 && (
              <div className="card">
                <div className="card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                    <Calendar size={16} color="var(--accent-primary)" />
                    <h2 className="card-title">Match Schedule</h2>
                  </div>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Group</th>
                        <th>Match</th>
                        <th>Map</th>
                        <th>Scheduled At</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.matches.map((m) => (
                        <tr key={m.id}>
                          <td>{m.group_name}</td>
                          <td className="mono">M{m.match_number}</td>
                          <td>{m.map_name}</td>
                          <td className="mono" style={{ fontSize: 'var(--text-xs)' }}>
                            {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : 'TBA'}
                          </td>
                          <td>
                            <span className="badge badge-info">{m.status}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
