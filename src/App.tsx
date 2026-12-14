import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import Login from "./pages/Login";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import SharedReport from "./pages/SharedReport";
import { DashboardLayout } from "./pages/dashboard/DashboardLayout";
import { HomePage } from "./pages/dashboard/HomePage";
import { HistoryPage } from "./pages/dashboard/HistoryPage";
import { SettingsPage } from "./pages/dashboard/SettingsPage";
import { ProfilePage } from "./pages/dashboard/ProfilePage";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { ReconTool } from "./components/ReconTool";

/**
 * Application routes.
 *
 * Public:   /            landing page
 *           /login       email sign-in
 *           /privacy     trust & transparency
 *           /terms       terms of service
 *           /r/:id       a shared read-only report
 *           /app         the workspace — no account required
 *
 * Signed in only:  /dashboard  saved history, settings, profile
 *
 * RECON AI is free and open source. The workspace and every analysis capability
 * are available without an account; signing in is opt-in and only adds saved
 * history and share links.
 */
export default function App() {
  return (
    <Routes>
      {/* Public */}
      {/* The landing page is a separate static document (index.html). */}
      <Route path="/" element={<LeaveApp />} />
      <Route path="/login" element={<Login />} />
      {/* These must be readable before signup. */}
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      {/* A shared report is public and read-only by design. */}
      <Route path="/r/:id" element={<SharedReport />} />

      {/* The workspace is public: no account is needed to analyse anything. */}
      <Route path="/app" element={<AppTool />} />

      {/* Signed in — saved data only */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** Full page load, so the server hands over the static landing page. */
function LeaveApp() {
  window.location.replace("/");
  return null;
}

/** The workspace with a back-to-landing affordance in its top bar. */
function AppTool() {
  const navigate = useNavigate();
  // The workspace sizes itself to a fixed-height container (`h-full` root with
  // its own overflow handling), so it needs a parent with a resolved height.
  return (
    <div className="h-[100dvh] overflow-hidden">
      <ReconTool onBack={() => navigate("/")} />
    </div>
  );
}
