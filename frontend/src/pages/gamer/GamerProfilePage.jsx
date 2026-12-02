import { useCallback, useEffect, useState } from 'react';
import { Award, Plus } from 'lucide-react';
import { api } from '../../services/api.js';

export default function GamerProfilePage() {
  const [profile, setProfile] = useState(null);
  const [gameTitle, setGameTitle] = useState('BGMI');
  const [inGameName, setInGameName] = useState('');
  const [inGameId, setInGameId] = useState('');
  const [bio, setBio] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadProfile = useCallback(async () => {
    const data = await api.get('/api/gamer/profile');
    setProfile(data);
    setBio(data?.user?.bio || '');
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveBio = async (e) => {
    e.preventDefault();
    await api.patch('/api/gamer/profile', { bio });
    setFeedback('Profile updated.');
    await loadProfile();
  };

  const handleAddIdentity = async (e) => {
    e.preventDefault();
    await api.post('/api/gamer/profile/identities', { gameTitle, inGameName, inGameId });
    setInGameName('');
    setInGameId('');
    setFeedback('Game identity saved.');
    await loadProfile();
  };

  return (
    <>
      <div>
        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 700 }}>
          @{profile?.user?.gamer_username || 'Gamer'} Profile
        </h1>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
          Esports identity, verified game IDs &amp; career achievements
        </p>
      </div>

      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="grid-2">
        <form className="card" onSubmit={handleSaveBio} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <h2 className="card-title">Gamer Bio</h2>
          <textarea className="textarea" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="IGL / Assaulter..." />
          <button type="submit" className="btn btn-primary btn-sm">Save Profile</button>
        </form>

        <form className="card" onSubmit={handleAddIdentity} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <h2 className="card-title">Add Game Identity</h2>
          <select className="select" value={gameTitle} onChange={(e) => setGameTitle(e.target.value)}>
            <option value="BGMI">BGMI</option>
            <option value="Free Fire">Free Fire</option>
            <option value="VALORANT">VALORANT</option>
          </select>
          <input className="input" placeholder="In-Game Name" required value={inGameName} onChange={(e) => setInGameName(e.target.value)} />
          <input className="input" placeholder="In-Game ID" required value={inGameId} onChange={(e) => setInGameId(e.target.value)} />
          <button type="submit" className="btn btn-secondary btn-sm"><Plus size={14} /> Link Game ID</button>
        </form>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 'var(--space-3)' }}>Linked Game Identities</h2>
          {(profile?.identities || []).length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>No linked game IDs yet.</p>
          ) : (
            profile.identities.map((id) => (
              <div key={id.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between' }}>
                <span><strong>{id.game_title}</strong> · {id.in_game_name}</span>
                <span className="mono">{id.in_game_id}</span>
              </div>
            ))
          )}
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 'var(--space-3)' }}><Award size={16} /> Career Achievements</h2>
          {(profile?.achievements || []).length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>No tournament achievements awarded yet.</p>
          ) : (
            profile.achievements.map((a) => (
              <div key={a.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border-subtle)' }}>
                <strong>{a.title}</strong> — {a.tournament_name} ({a.points} pts)
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
