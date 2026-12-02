import { useCallback, useEffect, useState } from 'react';
import { Check, Plus, UserPlus, X } from 'lucide-react';
import { api } from '../../services/api.js';

export default function GamerTeamPage() {
  const [teams, setTeams] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [gameTitle, setGameTitle] = useState('BGMI');
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteTeamId, setInviteTeamId] = useState('');
  const [feedback, setFeedback] = useState(null);

  const loadTeams = useCallback(async () => {
    const data = await api.get('/api/gamer/teams');
    setTeams(data?.teams || []);
    setInvitations(data?.invitations || []);
    if (data?.teams?.length > 0 && !inviteTeamId) {
      setInviteTeamId(String(data.teams[0].id));
    }
  }, [inviteTeamId]);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await api.post('/api/gamer/teams', { name, tag, gameTitle });
      setName('');
      setTag('');
      setFeedback({ kind: 'success', message: 'Team created.' });
      await loadTeams();
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Failed to create team' });
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteTeamId) return;
    setFeedback(null);
    try {
      await api.post(`/api/gamer/teams/${inviteTeamId}/invite`, { gamerUsername: inviteUsername });
      setInviteUsername('');
      setFeedback({ kind: 'success', message: `Invitation sent to @${inviteUsername}.` });
    } catch (err) {
      setFeedback({ kind: 'danger', message: err.message || 'Invite failed' });
    }
  };

  const handleRespond = async (invId, decision) => {
    await api.post(`/api/gamer/invitations/${invId}/respond`, { decision });
    await loadTeams();
  };

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>My Team &amp; Invitations</h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Create your squad roster and manage player invitations
        </p>
      </div>

      {feedback && (
        <div className={`alert ${feedback.kind === 'danger' ? 'alert-danger' : 'alert-success'}`}>
          {feedback.message}
        </div>
      )}

      {invitations.length > 0 && (
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 'var(--space-3)' }}>Pending Invitations</h2>
          {invitations.map((inv) => (
            <div key={inv.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--space-3)', backgroundColor: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)' }}>
              <div>
                <strong>{inv.team_name}</strong> [{inv.team_tag}] — invited by @{inv.invited_by_username}
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                <button className="btn btn-success btn-sm" onClick={() => handleRespond(inv.id, 'ACCEPTED')}><Check size={13} /> Accept</button>
                <button className="btn btn-danger btn-sm" onClick={() => handleRespond(inv.id, 'DECLINED')}><X size={13} /> Decline</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid-2">
        <form className="card" onSubmit={handleCreateTeam} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <h2 className="card-title">Create New Squad</h2>
          <input className="input" placeholder="Team Name" required value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input" placeholder="Tag (e.g. VLX)" required maxLength={10} value={tag} onChange={(e) => setTag(e.target.value)} />
          <select className="select" value={gameTitle} onChange={(e) => setGameTitle(e.target.value)}>
            <option value="BGMI">BGMI</option>
            <option value="Free Fire">Free Fire</option>
            <option value="VALORANT">VALORANT</option>
          </select>
          <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Create Team</button>
        </form>

        <form className="card" onSubmit={handleInvite} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <h2 className="card-title">Invite Player by Username</h2>
          <select className="select" value={inviteTeamId} onChange={(e) => setInviteTeamId(e.target.value)}>
            <option value="" disabled>Select your team...</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <input className="input" placeholder="Gamer Username" required value={inviteUsername} onChange={(e) => setInviteUsername(e.target.value)} />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={!inviteTeamId}><UserPlus size={14} /> Send Invite</button>
        </form>
      </div>

      <div className="grid-2">
        {teams.map((team) => (
          <div key={team.id} className="card">
            <div className="card-header">
              <h3 className="card-title">{team.name} [{team.tag}]</h3>
              <span className="badge badge-info">{team.game_title}</span>
            </div>
            {(team.members || []).map((m) => (
              <div key={m.user_id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '1px solid var(--border-subtle)', fontSize: 'var(--text-sm)' }}>
                <span>@{m.gamer_username || m.name}</span>
                <span className="badge badge-neutral">{m.role}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
