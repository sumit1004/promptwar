import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Gamepad2, Sparkles } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.jsx';

export default function GamerLoginPage() {
  const { gamerLogin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleFillDemo = () => {
    setEmail('gamer@evoq.gg');
    setPassword('EvoQ@2026');
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await gamerLogin(email, password);
      navigate('/gamer', { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to sign in');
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
            <h1 style={{ fontSize: 'var(--text-xl)', fontWeight: 700 }}>EvoQ Player Portal</h1>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
              Sign in to manage your squad, matches &amp; standings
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
            <label className="form-label" htmlFor="gamer-email">
              Player Email
            </label>
            <input
              id="gamer-email"
              type="email"
              className="input"
              placeholder="gamer@evoq.gg"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="gamer-password">
              Password
            </label>
            <input
              id="gamer-password"
              type="password"
              className="input"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="button" className="btn btn-secondary" onClick={handleFillDemo}>
            <Sparkles size={16} />
            Fill Demo Gamer Credentials
          </button>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In to EvoQ'}
          </button>
        </form>

        <div style={{ marginTop: 'var(--space-5)', textAlign: 'center', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span>
            New player?{' '}
            <Link to="/gamer/register" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
              Create gamer account
            </Link>
          </span>
          <span>
            Tournament organizer?{' '}
            <Link to="/login" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              Organizer Login
            </Link>
          </span>
        </div>
      </div>
    </div>
  );
}
