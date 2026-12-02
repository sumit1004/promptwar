import { useEffect, useState } from 'react';
import { Calendar, Key } from 'lucide-react';
import { api } from '../../services/api.js';

export default function GamerMatchesPage() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/api/gamer/matches')
      .then((data) => setMatches(data?.matches || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Match Center</h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Your round allocations, match schedule, and released room credentials
        </p>
      </div>

      <div className="card">
        {loading ? (
          <p>Loading matches...</p>
        ) : matches.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>No matches scheduled for your squads yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tournament</th>
                  <th>Round / Group</th>
                  <th>Match</th>
                  <th>Scheduled</th>
                  <th>Room Credentials</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m) => (
                  <tr key={m.id}>
                    <td>{m.tournament_name}</td>
                    <td>{m.round_name} · {m.group_name}</td>
                    <td className="mono">M{m.match_number} ({m.map_name})</td>
                    <td className="mono" style={{ fontSize: 'var(--text-xs)' }}>
                      <Calendar size={12} style={{ marginRight: 4 }} />
                      {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : 'TBA'}
                    </td>
                    <td className="mono" style={{ fontSize: 'var(--text-xs)' }}>
                      {m.credentials_released ? (
                        <span className="badge badge-success">
                          <Key size={12} /> {m.lobby_code} / {m.lobby_password}
                        </span>
                      ) : (
                        <span className="badge badge-neutral">Locked until release</span>
                      )}
                    </td>
                    <td><span className="badge badge-info">{m.status}</span></td>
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
