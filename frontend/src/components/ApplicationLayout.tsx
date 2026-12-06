import type { ReactNode } from "react";
import { Outlet } from "react-router-dom";
import SiteNavigation, {
  type ThemePreference,
} from "./SiteNavigation";
import type { UserRole } from "../features/profile/types";

interface ApplicationLayoutProps {
  theme: ThemePreference;
  role: UserRole;
  isLoggingOut: boolean;
  logoutError: string;
  onThemeChange: () => void;
  onLogout: () => void;
  sidebar?: ReactNode;
}

export function ApplicationLayout({
  theme,
  role,
  isLoggingOut,
  logoutError,
  onThemeChange,
  onLogout,
  sidebar,
}: ApplicationLayoutProps) {
  return (
    <div className="application-layout">
      <SiteNavigation
        variant="application"
        role={role}
        theme={theme}
        onThemeChange={onThemeChange}
        isAuthenticated
        isLoggingOut={isLoggingOut}
        onLogout={onLogout}
      />
      {logoutError && (
        <p className="form-error logout-error" role="alert">
          {logoutError}
        </p>
      )}
      <main className="application-main">
        <div className="application-container">
          {sidebar ? (
            <div className="application-grid">
              <aside className="application-sidebar" aria-label="Page sidebar">
                {sidebar}
              </aside>
              <div className="application-content">
                <Outlet />
              </div>
            </div>
          ) : (
            <Outlet />
          )}
        </div>
      </main>
    </div>
  );
}
