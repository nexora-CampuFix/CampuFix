import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../features/auth/AuthContext";
import type { UserRole } from "../features/profile/types";
import { RouteStatusPage } from "./RouteStatusPage";
import { useLanguage } from "../lib/LanguageContext";

interface ProtectedRouteProps {
  children?: ReactNode;
  allowedRoles: readonly UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { session, loading, profile, profileLoading, profileError } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  if (loading) {
    return (
      <main className="page-main">
        <p className="backend-status" role="status">
          {t("route.checkingSession")}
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
          {t("route.verifyingProfile")}
        </p>
      </main>
    );
  }

  if (profileError || !profile) {
    return (
      <RouteStatusPage
        code={t("route.profileUnavailable")}
        title={t("route.verifyAccess")}
        message={profileError || t("route.profileLoadError")}
        linkLabel={t("route.returnToSignIn")}
        linkTo="/login"
      />
    );
  }

  if (!allowedRoles.includes(profile.role)) {
    return (
      <RouteStatusPage
        code="403"
        title={t("route.accessDenied")}
        message={t("route.accessDeniedMessage")}
        linkLabel={t("route.returnHome")}
        linkTo="/"
      />
    );
  }

  return children ?? <Outlet />;
}
