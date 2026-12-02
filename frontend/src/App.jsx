import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth.jsx';
import AppShell from './components/layout/AppShell.jsx';
import LandingPage from './pages/LandingPage.jsx';
import HowItWorksPage from './pages/HowItWorksPage.jsx';
import PricingPage from './pages/PricingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import CommandCenterPage from './pages/CommandCenterPage.jsx';
import AgentConsolePage from './pages/AgentConsolePage.jsx';
import ApprovalInboxPage from './pages/ApprovalInboxPage.jsx';
import ActivityLogPage from './pages/ActivityLogPage.jsx';
import TournamentListPage from './pages/TournamentListPage.jsx';
import CreateTournamentWizard from './pages/CreateTournamentWizard.jsx';
import TournamentWorkspaceLayout from './pages/TournamentWorkspaceLayout.jsx';
import RegistrationsAndImportPage from './pages/RegistrationsAndImportPage.jsx';
import TeamsAndStructurePage from './pages/TeamsAndStructurePage.jsx';
import MatchVisionAuditPage from './pages/MatchVisionAuditPage.jsx';
import LeaderboardAndAnalyticsPage from './pages/LeaderboardAndAnalyticsPage.jsx';
import PublicEventPage from './pages/PublicEventPage.jsx';
import PublicRegisterPage from './pages/PublicRegisterPage.jsx';
import PublicLeaderboardPage from './pages/PublicLeaderboardPage.jsx';
import ObsOverlayPage from './pages/ObsOverlayPage.jsx';
import GamerShell from './components/layout/GamerShell.jsx';
import GamerLoginPage from './pages/gamer/GamerLoginPage.jsx';
import GamerRegisterPage from './pages/gamer/GamerRegisterPage.jsx';
import GamerHomePage from './pages/gamer/GamerHomePage.jsx';
import GamerDiscoverPage from './pages/gamer/GamerDiscoverPage.jsx';
import GamerRegistrationsPage from './pages/gamer/GamerRegistrationsPage.jsx';
import GamerTeamPage from './pages/gamer/GamerTeamPage.jsx';
import GamerMatchesPage from './pages/gamer/GamerMatchesPage.jsx';
import GamerResultsPage from './pages/gamer/GamerResultsPage.jsx';
import GamerNotificationsPage from './pages/gamer/GamerNotificationsPage.jsx';
import GamerProfilePage from './pages/gamer/GamerProfilePage.jsx';

function ProtectedOrganizerRoute({ children }) {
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

  if (user.accountType === 'GAMER') {
    return <Navigate to="/gamer" replace />;
  }

  return children;
}

function ProtectedGamerRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <p style={{ color: 'var(--text-secondary)' }}>Verifying player session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/gamer/login" replace />;
  }

  if (user.accountType !== 'GAMER') {
    return <Navigate to="/app" replace />;
  }

  return children;
}

function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <p style={{ color: 'var(--text-secondary)' }}>Loading EvoQ × OpsPulse...</p>
      </div>
    );
  }

  if (user) {
    return <Navigate to={user.accountType === 'GAMER' ? '/gamer' : '/app'} replace />;
  }

  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Marketing & Public Routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/t/:slug" element={<PublicEventPage />} />
          <Route path="/t/:slug/register" element={<PublicRegisterPage />} />
          <Route path="/t/:slug/leaderboard" element={<PublicLeaderboardPage />} />
          <Route path="/overlay/:token" element={<ObsOverlayPage />} />

          {/* Auth Routes */}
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
            path="/gamer/login"
            element={
              <PublicOnlyRoute>
                <GamerLoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/gamer/register"
            element={
              <PublicOnlyRoute>
                <GamerRegisterPage />
              </PublicOnlyRoute>
            }
          />

          {/* Protected Gamer Portal */}
          <Route
            path="/gamer"
            element={
              <ProtectedGamerRoute>
                <GamerShell />
              </ProtectedGamerRoute>
            }
          >
            <Route index element={<GamerHomePage />} />
            <Route path="discover" element={<GamerDiscoverPage />} />
            <Route path="registrations" element={<GamerRegistrationsPage />} />
            <Route path="team" element={<GamerTeamPage />} />
            <Route path="matches" element={<GamerMatchesPage />} />
            <Route path="results" element={<GamerResultsPage />} />
            <Route path="notifications" element={<GamerNotificationsPage />} />
            <Route path="profile" element={<GamerProfilePage />} />
          </Route>

          {/* Protected Organizer Control Room */}
          <Route
            path="/app"
            element={
              <ProtectedOrganizerRoute>
                <AppShell />
              </ProtectedOrganizerRoute>
            }
          >
            <Route index element={<CommandCenterPage />} />
            <Route path="agent" element={<AgentConsolePage />} />
            <Route path="agent/runs/:id" element={<AgentConsolePage />} />
            <Route path="approvals" element={<ApprovalInboxPage />} />
            <Route path="activity" element={<ActivityLogPage />} />
            <Route path="tournaments" element={<TournamentListPage />} />
            <Route path="tournaments/new" element={<CreateTournamentWizard />} />
            <Route path="tournaments/:id" element={<TournamentWorkspaceLayout />}>
              <Route index element={<RegistrationsAndImportPage />} />
              <Route path="structure" element={<TeamsAndStructurePage />} />
              <Route path="vision" element={<MatchVisionAuditPage />} />
              <Route path="leaderboard" element={<LeaderboardAndAnalyticsPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
