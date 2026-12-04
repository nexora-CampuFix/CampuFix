
import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import "./App.css";
import SignInForm, {
  type RegistrationCredentials,
  type RegistrationResult,
} from "./components/SignInForm";
import { ProtectedRoute } from "./components/ProtectedRoute";
import SiteNavigation, { type ThemePreference } from "./components/SiteNavigation";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import ProfilePage from "./features/profile/ProfilePage";

interface HealthResponse {
  success: boolean;
  message: string;
  timestamp: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function registerAccount(
  credentials: RegistrationCredentials,
): Promise<RegistrationResult> {
  const response = await fetch("/api/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    if (!response.ok) {
      throw new Error(`Registration failed (${response.status}).`);
    }
    throw new Error("The registration service returned an invalid response.");
  }
  const payload: unknown = await response.json();

  if (!response.ok) {
    const errorMessage =
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.message === "string"
        ? payload.error.message
        : `Registration failed (${response.status}).`;
    throw new Error(errorMessage);
  }

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    typeof payload.data.emailConfirmationRequired !== "boolean"
  ) {
    throw new Error("The registration service returned an invalid response.");
  }

  return {
    emailConfirmationRequired: payload.data.emailConfirmationRequired,
  };
}

function getSavedTheme(): ThemePreference {
  return localStorage.getItem("campufix-theme") === "dark" ? "dark" : "light";
}

function AppRoutes() {
  const [theme, setTheme] = useState<ThemePreference>(getSavedTheme);
  const [backendStatus, setBackendStatus] = useState("Connecting...");
  const [logoutError, setLogoutError] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { session, signIn, signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("campufix-theme", theme);
  }, [theme]);

  useEffect(() => {
    const apiUrl = import.meta.env.DEV
      ? ""
      : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");

    fetch(`${apiUrl}/api/health`)
      .then((response) => {
        if (!response.ok) {
          throw new Error("Backend request failed");
        }
        return response.json();
      })
      .then((data: HealthResponse) => {
        setBackendStatus(data.message);
      })
      .catch(() => {
        setBackendStatus("Cannot connect to CampuFix Backend");
      });
  }, []);

  async function handleSignIn(credentials: { email: string; password: string }) {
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

  const publicHome = (
    <HomePage
      backendStatus={backendStatus}
      onSignIn={handleSignIn}
      onSignUp={registerAccount}
    />
  );

  return (
    <div className="app-shell" data-theme={theme}>
      <SiteNavigation
        theme={theme}
        onThemeChange={() => setTheme((currentTheme) => currentTheme === "light" ? "dark" : "light")}
        isAuthenticated={Boolean(session)}
        isLoggingOut={isLoggingOut}
        onLogout={() => void handleLogout()}
      />
      {logoutError && (
        <p className="form-error logout-error" role="alert">
          {logoutError}
        </p>
      )}
      <Routes>
        <Route path="/" element={publicHome} />
        <Route path="/login" element={publicHome} />
        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AuthenticatedHome />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

function HomePage({
  backendStatus,
  onSignIn,
  onSignUp,
}: {
  backendStatus: string;
  onSignIn: (credentials: { email: string; password: string }) => Promise<void>;
  onSignUp: (credentials: RegistrationCredentials) => Promise<RegistrationResult>;
}) {
  return (
    <main className="page-main">
      <section className="hero" id="home" aria-label="CampuFix">
        <div className="hero-corner hero-corner--left" aria-hidden="true">
          <span className="corner-stripe--gold" />
          <span className="corner-stripe--blue" />
        </div>
        <img
          className="hero-logo"
          src="/campufix%20logo.png"
          alt="CampuFix — Report · Track · Resolve"
        />
        <div className="hero-corner hero-corner--right" aria-hidden="true">
          <span className="corner-stripe--gold" />
          <span className="corner-stripe--blue" />
        </div>
      </section>

      <section className="intro" id="about">
        <h1>Building a better campus, together.</h1>
        <p>
          Report maintenance issues, track your requests and help create a safer,
          more comfortable university environment. All in one place.
        </p>
      </section>

      <section aria-label="Sign in or sign up">
        <SignInForm onSignIn={onSignIn} onSignUp={onSignUp} />
      </section>
      <p className="backend-status" role="status" aria-live="polite">
        {backendStatus}
      </p>
    </main>
  );
}

function AuthenticatedHome() {
  const { session } = useAuth();

  return (
    <main className="page-main">
      <section className="authenticated-panel" aria-label="Your CampuFix account">
        <h1>Welcome to CampuFix</h1>
        <p>You are signed in as {session?.user.email}.</p>
      </section>
    </main>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
