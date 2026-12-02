import { useCallback, useEffect, useState } from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import { Calendar, Layers, UserMinus } from 'lucide-react';
import { api } from '../services/api.js';

export default function TeamsAndStructurePage() {
  const { id } = useParams();
  const { refreshTournamentContext } = useOutletContext();

  const [teams, setTeams] = useState([]);
  const [groups, setGroups] = useState([]);
  const [matches, setMatches] = useState([]);
  const [conflicts, setConflicts] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [tRes, gRes, mRes] = await Promise.all([
        api.get(`/api/tournaments/${id}/teams`),
        api.get(`/api/tournaments/${id}/groups`),
        api.get(`/api/tournaments/${id}/matches`),
      ]);
      setTeams(tRes?.teams || []);
      setGroups(gRes?.groups || []);
      setMatches(mRes?.matches || []);
      setConflicts(mRes?.conflicts || null);
    } catch (err) {
      setError(err.message || 'Failed to load teams and structure');
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleGenerateGroups = async () => {
    setBusy('GROUPS');
    setError('');
    try {
      await api.post(`/api/tournaments/${id}/groups/generate`, {
        roundName: 'Qualifiers Round 1',
        groupSize: 16,
        advanceCount: 8,
        resetExisting: true,
      });
      await loadAll();
      if (refreshTournamentContext) refreshTournamentContext();
    } catch (err) {
      setError(err.message || 'Failed to generate groups');
    } finally {
      setBusy('');
    }
  };

  const handleGenerateSchedule = async () => {
    setBusy('SCHEDULE');
    setError('');
    try {
      await api.post(`/api/tournaments/${id}/schedule/generate`, {
        matchesPerGroup: 3,
        intervalMinutes: 45,
      });
      await loadAll();
      if (refreshTournamentContext) refreshTournamentContext();
    } catch (err) {
      setError(err.message || 'Failed to generate schedule');
    } finally {
      setBusy('');
    }
  };

  const handleWithdrawTeam = async (teamId, teamName) => {
    setBusy(`WITHDRAW-${teamId}`);
    setError('');
    try {
      await api.post(`/api/tournaments/${id}/teams/${teamId}/withdraw`, {
        reason: `Withdrawn by organizer from ${teamName}`,
      });
      await loadAll();
      if (refreshTournamentContext) refreshTournamentContext();
    } catch (err) {
      setError(err.message || 'Failed to withdraw team');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <div className="card">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Structure &amp; Fixture Generators</h2>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
              Snake-seeded group allocation and conflict-free lobby scheduling
            </p>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary btn-sm"
              disabled={Boolean(busy)}
              onClick={handleGenerateGroups}
            >
              <Layers size={14} />
              {busy === 'GROUPS' ? 'Generating...' : 'Generate Groups'}
            </button>
            <button
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy) || groups.length === 0}
              onClick={handleGenerateSchedule}
            >
              <Calendar size={14} />
              {busy === 'SCHEDULE' ? 'Scheduling...' : 'Generate Schedule'}
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {conflicts && (
        <div className={`alert ${conflicts.hasConflicts ? 'alert-danger' : 'alert-success'}`}>
          {conflicts.hasConflicts
            ? 'Schedule conflict detected between overlapping matches!'
            : `Conflict Audit: 0 overlapping group or team slots across ${matches.length} scheduled matches.`}
        </div>
      )}

      {groups.length > 0 && (
        <div className="grid-3">
          {groups.map((grp) => (
            <div key={grp.id} className="card">
              <div className="card-header">
                <h3 className="card-title">{grp.name}</h3>
                <span className="badge badge-info">
                  {grp.teams?.length || 0} / {grp.capacity}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {(grp.teams || []).map((t) => (
                  <div
                    key={t.team_id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 'var(--text-xs)',
                      padding: '0.35rem 0.5rem',
                      backgroundColor: 'var(--bg-elevated)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <span>
                      <span className="mono" style={{ color: 'var(--text-muted)', marginRight: '0.4rem' }}>
                        #{String(t.slot_number).padStart(2, '0')}
                      </span>
                      {t.team_name}
                    </span>
                    <span className="mono" style={{ color: 'var(--text-secondary)' }}>
                      {t.team_tag}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {matches.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Match Fixtures ({matches.length})</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Match</th>
                  <th>Group</th>
                  <th>Map</th>
                  <th>Lobby Code</th>
                  <th>Scheduled At</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m) => (
                  <tr key={m.id}>
                    <td className="mono">
                      #{m.id} (M{m.match_number})
                    </td>
                    <td>{m.group_name}</td>
                    <td>{m.map_name}</td>
                    <td className="mono">{m.lobby_code}</td>
                    <td className="mono" style={{ fontSize: 'var(--text-xs)' }}>
                      {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : '—'}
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

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Registered Teams &amp; Rosters ({teams.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Seed</th>
                <th>Team</th>
                <th>Group</th>
                <th>Players</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((team) => (
                <tr key={team.id}>
                  <td className="mono">#{team.seed_number || '—'}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{team.name}</div>
                    <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                      {team.tag}
                    </div>
                  </td>
                  <td>{team.group_name || 'Unassigned'}</td>
                  <td style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                    {(team.players || []).map((p) => `${p.in_game_name} (${p.in_game_id})`).join(', ')}
                  </td>
                  <td>
                    <span className={`badge ${team.status === 'ACTIVE' ? 'badge-success' : 'badge-danger'}`}>
                      {team.status}
                    </span>
                  </td>
                  <td>
                    {team.status === 'ACTIVE' && (
                      <button
                        className="btn btn-danger btn-sm"
                        disabled={Boolean(busy)}
                        onClick={() => handleWithdrawTeam(team.id, team.name)}
                      >
                        <UserMinus size={13} />
                        Withdraw Team
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
