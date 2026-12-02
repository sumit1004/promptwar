import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { useSocket } from '../hooks/useSocket.js';

export default function ObsOverlayPage() {
  const { token } = useParams();
  const [overlayData, setOverlayData] = useState(null);
  const [error, setError] = useState('');

  const loadOverlay = useCallback(async () => {
    try {
      const data = await api.get(`/api/overlay/${token}`);
      setOverlayData(data);
    } catch (err) {
      setError(err.message || 'Invalid OBS overlay token');
    }
  }, [token]);

  useEffect(() => {
    loadOverlay();
  }, [loadOverlay]);

  const socketHandlers = useMemo(
    () => ({
      'leaderboard:published': (payload) => {
        if (payload?.standings) {
          setOverlayData((prev) => ({
            ...(prev || {}),
            publishedAt: payload.publishedAt,
            standings: payload.standings,
          }));
        }
      },
    }),
    []
  );

  useSocket({
    tournamentId: overlayData?.tournament?.id || null,
    handlers: socketHandlers,
  });

  if (error) {
    return (
      <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', background: 'transparent', padding: 48 }}>
        <div className="alert alert-danger">{error}</div>
      </div>
    );
  }

  const standings = (overlayData?.standings || []).slice(0, 16);

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        background: 'transparent',
        padding: '48px 72px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          backgroundColor: 'rgba(11, 15, 23, 0.92)',
          border: '1px solid rgba(59, 130, 246, 0.45)',
          borderRadius: 12,
          padding: '28px 36px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20,
            borderBottom: '1px solid #243044',
            paddingBottom: 14,
          }}
        >
          <div>
            <div className="mono" style={{ fontSize: 12, color: '#67e8f9', letterSpacing: '0.08em' }}>
              LIVE TOURNAMENT STANDINGS · OPSPULSE BROADCAST
            </div>
            <h1 style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>
              {overlayData?.tournament?.name || 'Loading Broadcast...'}
            </h1>
          </div>
          <span className="badge badge-success">LIVE</span>
        </div>

        {standings.length === 0 ? (
          <p style={{ color: '#94a3b8', fontSize: 16 }}>
            Awaiting published standings snapshot...
          </p>
        ) : (
          <table className="data-table" style={{ fontSize: 15 }}>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Team</th>
                <th>Matches</th>
                <th>Placement</th>
                <th>Elims</th>
                <th>Total Pts</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row) => (
                <tr key={row.team_id}>
                  <td className="mono" style={{ fontWeight: 700, color: '#93c5fd' }}>
                    #{String(row.rank).padStart(2, '0')}
                  </td>
                  <td style={{ fontWeight: 700 }}>{row.team_name}</td>
                  <td className="mono">{row.matches_played}</td>
                  <td className="mono">{row.placement_points}</td>
                  <td className="mono">{row.total_kills ?? row.kill_points}</td>
                  <td className="mono" style={{ fontWeight: 700, color: '#6ee7b7', fontSize: 17 }}>
                    {row.total_points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
