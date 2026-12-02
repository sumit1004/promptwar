import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Gamepad2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.jsx';

export default function GamerRegisterPage() {
  const { gamerRegister } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [gamerUsername, setGamerUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await gamerRegister({ name, email, password, gamerUsername, country });
      navigate('/gamer', { replace: true });
    } catch (err) {
      setError(err.message || 'Gamer registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-brand-icon" style={{ color: 'var(--status-info)', borderColor: 'rgba(6, 182, 212, 0.4)' }}>
            <Gamepad2 size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: 'var(--text-xl)', fontWeight: 700 }}>Create Gamer Account</h1>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
              Build your EvoQ esports identity &amp; join tournaments
            </p>
          </div>
        </div>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 'var(--space-4)' }}>
            {error}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="form-group">
            <label className="form-label">Gamer Username</label>
            <input
              className="input"
              required
              minLength={3}
              placeholder="RohanClutch"
              value={gamerUsername}
              onChange={(e) => setGamerUsername(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Email</label>
            <input type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>

          <div className="form-group">
            <label className="form-label">Password (min 8 chars)</label>
            <input type="password" className="input" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>

          <div className="form-group">
            <label className="form-label">Country (Optional)</label>
            <input className="input" placeholder="India" value={country} onChange={(e) => setCountry(e.target.value)} />
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating Account...' : 'Join EvoQ'}
          </button>
        </form>

        <p style={{ marginTop: 'var(--space-5)', textAlign: 'center', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
          Already registered?{' '}
          <Link to="/gamer/login" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
            Gamer Login
          </Link>
        </p>
      </div>
    </div>
  );
}
