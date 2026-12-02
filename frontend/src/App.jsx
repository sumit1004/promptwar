import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth.jsx';
import AppShell from './components/layout/AppShell.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import CommandCenterPage from './pages/CommandCenterPage.jsx';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <p style={{ color: 'var(--text-secondary)' }}>Verifying session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <p style={{ color: 'var(--text-secondary)' }}>Loading OpsPulse Studio...</p>
      </div>
    );
  }

  if (user) {
    return <Navigate to="/app" replace />;
  }

  return children;
}

function ModulePlaceholder({ title, description }) {
  return (
    <div className="card">
      <h1 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, marginBottom: '0.5rem' }}>{title}</h1>
      <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{description}</p>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <RegisterPage />
              </PublicOnlyRoute>
            }
          />

          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<CommandCenterPage />} />
            <Route
              path="agent"
              element={
                <ModulePlaceholder
                  title="Agent Console"
                  description="Autonomous Gemini tournament operations console will stream live agent steps and tool executions here in Phase 2+."
                />
              }
            />
            <Route
              path="approvals"
              element={
                <ModulePlaceholder
                  title="Approvals Gate"
                  description="Human-in-the-loop approval queue for high-impact tournament actions."
                />
              }
            />
            <Route
              path="tournaments"
              element={
                <ModulePlaceholder
                  title="Tournaments"
                  description="Manage tournament rosters, rounds, groups, match schedules, and live overlays."
                />
              }
            />
            <Route
              path="activity"
              element={
                <ModulePlaceholder
                  title="Activity Log"
                  description="Immutable audit trail of organizer, system, and agent actions."
                />
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
