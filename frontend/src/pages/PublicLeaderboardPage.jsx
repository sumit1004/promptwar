import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { api } from '../services/api.js';
import { useSocket } from '../hooks/useSocket.js';
import { PublicNavbar } from './LandingPage.jsx';

export default function PublicLeaderboardPage() {
  const { slug } = useParams();
  const [tournament, setTournament] = useState(null);
  const [standings, setStandings] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await api.get(`/api/public/tournaments/${slug}`);
      setTournament(res.tournament);
      setStandings(res.leaderboard?.standings || []);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  const socketHandlers = useMemo(
    () => ({
      'leaderboard:published': (payload) => {
        if (payload?.standings) {
          setStandings(payload.standings);
        }
      },
    }),
    []
  );
  useSocket({ tournamentId: tournament?.id || null, handlers: socketHandlers });

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-canvas)' }}>
      <PublicNavbar />
      <main className="public-container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-5)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Trophy size={22} color="var(--status-warning)" />
            <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>
              {tournament?.name || 'Live Standings'}
            </h1>
          </div>
          <Link to={`/t/${slug}`} className="btn btn-secondary btn-sm">
            Back to Event Hub
          </Link>
        </div>

        <div className="card">
          {loading ? (
            <p style={{ color: 'var(--text-secondary)' }}>Loading published standings...</p>
          ) : standings.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)' }}>
              No standings have been published yet. Standings update automatically as soon as the organizer publishes.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Team</th>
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
      </main>
    </div>
  );
}
