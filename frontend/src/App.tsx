
import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Route,
  Routes,
  Outlet,
  useNavigate,
} from "react-router-dom";
import "./App.css";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { ApplicationLayout } from "./components/ApplicationLayout";
import SiteNavigation, { type ThemePreference } from "./components/SiteNavigation";
import { NotFoundPage } from "./components/RouteStatusPage";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { registerAccount } from "./features/auth/api/authApi";
import type { SignInCredentials } from "./features/auth/types";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { AdminDashboardPage } from "./features/dashboard/AdminDashboardPage";
import { AdminRequestQueuePage } from "./features/requests/components/AdminRequestQueuePage";
import { TechnicianDashboardPage } from "./features/dashboard/TechnicianDashboardPage";
import { AdminUsersPage } from "./features/users/AdminUsersPage";
import { AdminReportsPage } from "./features/reports/AdminReportsPage";
import { HomePage } from "./features/home/HomePage";
import ProfilePage from "./features/profile/ProfilePage";
import { approvedRoles } from "./features/profile/types";
import { getBackendHealth } from "./lib/healthApi";
import { EmailVerificationPage } from "./features/auth/components/EmailVerificationPage";
import { MyRequestsPage } from "./features/requests/components/MyRequestsPage";
import { RequestDetailPage } from "./features/requests/components/RequestDetailPage";
import { RequestSubmissionPage } from "./features/requests/components/RequestSubmissionPage";
import { LanguageProvider, useLanguage } from "./lib/LanguageContext";

function getSavedTheme(): ThemePreference {
  return localStorage.getItem("campufix-theme") === "dark" ? "dark" : "light";
}

function AppRoutes() {
  const [theme, setTheme] = useState<ThemePreference>(getSavedTheme);
  const [backendStatus, setBackendStatus] = useState<"connecting" | "connected" | "unavailable">("connecting");
  const [logoutError, setLogoutError] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { session, profile, signIn, signOut } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("campufix-theme", theme);
  }, [theme]);

  useEffect(() => {
    getBackendHealth()
      .then(() => {
        setBackendStatus("connected");
      })
      .catch(() => {
        setBackendStatus("unavailable");
      });
  }, []);

  async function handleSignIn(credentials: SignInCredentials) {
    await signIn(credentials);
    navigate("/app", { replace: true });
  }

  async function handleLogout() {
    if (isLoggingOut) {
      return;
    }

    setLogoutError("");
    setIsLoggingOut(true);
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(
        error instanceof Error
          ? error.message
          : "We couldn't sign you out. Please try again.",
      );
    } finally {
      setIsLoggingOut(false);
    }
  }

  const onThemeChange = () =>
    setTheme((currentTheme) => currentTheme === "light" ? "dark" : "light");
  const onLogout = () => void handleLogout();
  const backendStatusMessage = t(
    backendStatus === "connecting"
      ? "backend.connecting"
      : backendStatus === "connected"
        ? "backend.connected"
        : "backend.unavailable",
  );

  return (
    <div className="app-shell" data-theme={theme}>
      <Routes>
        <Route
          element={
            <PublicLayout
              theme={theme}
              isAuthenticated={Boolean(session)}
              isLoggingOut={isLoggingOut}
              logoutError={logoutError}
              onThemeChange={onThemeChange}
              onLogout={onLogout}
            />
          }
        >
          <Route
            path="/"
            element={
              <HomePage
                backendStatus={backendStatusMessage}
                onSignIn={handleSignIn}
                onSignUp={registerAccount}
              />
            }
          />
          <Route
            path="/login"
            element={
              <HomePage
                backendStatus={backendStatusMessage}
                onSignIn={handleSignIn}
                onSignUp={registerAccount}
              />
            }
          />
          <Route
            path="/register"
            element={
              <HomePage
                backendStatus={backendStatusMessage}
                onSignIn={handleSignIn}
                onSignUp={registerAccount}
                authMode="sign-up"
              />
            }
          />
          <Route
            path="/verify-email"
            element={<EmailVerificationPage />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={approvedRoles} />}>
          <Route
            element={
              profile ? (
                <ApplicationLayout
                  theme={theme}
                  role={profile.role}
                  isLoggingOut={isLoggingOut}
                  logoutError={logoutError}
                  onThemeChange={onThemeChange}
                  onLogout={onLogout}
                />
              ) : null
            }
          >
            <Route path="/app" element={<DashboardPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route element={<ProtectedRoute allowedRoles={["ADMIN"]} />}>
              <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
              <Route path="/admin/requests" element={<AdminRequestQueuePage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/requests/:requestId" element={<RequestDetailPage />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={["TECHNICIAN"]} />}>
              <Route path="/technician/dashboard" element={<TechnicianDashboardPage />} />
              <Route path="/technician/requests/:requestId" element={<RequestDetailPage />} />
            </Route>
          </Route>
        </Route>
        <Route element={<ProtectedRoute allowedRoles={["STUDENT", "STAFF"]} />}>
          <Route
            element={
              profile ? (
                <ApplicationLayout
                  theme={theme}
                  role={profile.role}
                  isLoggingOut={isLoggingOut}
                  logoutError={logoutError}
                  onThemeChange={onThemeChange}
                  onLogout={onLogout}
                />
              ) : null
            }
          >
            <Route path="/requests" element={<MyRequestsPage />} />
            <Route path="/requests/new" element={<RequestSubmissionPage />} />
            <Route path="/requests/:requestId" element={<RequestDetailPage />} />
          </Route>
        </Route>
      </Routes>
    </div>
  );
}

function PublicLayout({
  theme,
  isAuthenticated,
  isLoggingOut,
  logoutError,
  onThemeChange,
  onLogout,
}: {
  theme: ThemePreference;
  isAuthenticated: boolean;
  isLoggingOut: boolean;
  logoutError: string;
  onThemeChange: () => void;
  onLogout: () => void;
}) {
  return (
    <>
      <SiteNavigation
        variant="public"
        theme={theme}
        onThemeChange={onThemeChange}
        isAuthenticated={isAuthenticated}
        isLoggingOut={isLoggingOut}
        onLogout={onLogout}
      />
      {logoutError && (
        <p className="form-error logout-error" role="alert">{logoutError}</p>
      )}
      <Outlet />
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}

export default App;
