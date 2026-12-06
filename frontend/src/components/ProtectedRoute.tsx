import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../features/auth/AuthContext";
import type { UserRole } from "../features/profile/types";
import { RouteStatusPage } from "./RouteStatusPage";

interface ProtectedRouteProps {
  children?: ReactNode;
  allowedRoles: readonly UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { session, loading, profile, profileLoading, profileError } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <main className="page-main">
        <p className="backend-status" role="status">
          Checking your session...
        </p>
      </main>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (profileLoading) {
    return (
      <main className="page-main">
        <p className="backend-status" role="status">
          Verifying your CampuFix profile...
        </p>
      </main>
    );
  }

  if (profileError || !profile) {
    return (
      <RouteStatusPage
        code="Profile unavailable"
        title="We couldn't verify your access"
        message={profileError || "Your authenticated profile could not be loaded. Please try again."}
        linkLabel="Return to sign in"
        linkTo="/login"
      />
    );
  }

  if (!allowedRoles.includes(profile.role)) {
    return (
      <RouteStatusPage
        code="403"
        title="Access denied"
        message="Your account doesn't have permission to access this page."
        linkLabel="Return home"
        linkTo="/"
      />
    );
  }

  return children ?? <Outlet />;
}
