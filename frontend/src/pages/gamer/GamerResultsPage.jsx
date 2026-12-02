import { useEffect, useState } from 'react';
import { api } from '../../services/api.js';

export default function GamerResultsPage() {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/api/gamer/results')
      .then((data) => setResults(data?.results || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>Results &amp; Standings</h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Confirmed match placements, kills, and tournament points
        </p>
      </div>

      <div className="card">
        {loading ? (
          <p>Loading results...</p>
        ) : results.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>No confirmed match results yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tournament</th>
                  <th>Match</th>
                  <th>Team</th>
                  <th>Placement</th>
                  <th>Kills</th>
                  <th>Total Pts</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, idx) => (
                  <tr key={idx}>
                    <td>{r.tournament_name}</td>
                    <td className="mono">M{r.match_number} ({r.map_name})</td>
                    <td>{r.team_name}</td>
                    <td className="mono">#{r.placement}</td>
                    <td className="mono">{r.kills}</td>
                    <td className="mono" style={{ fontWeight: 700, color: '#6ee7b7' }}>{r.total_points}</td>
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
