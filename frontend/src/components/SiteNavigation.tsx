import { Link, useLocation } from "react-router-dom";
import {
  approvedRoles,
  type UserRole,
} from "../features/profile/types";
import { useLanguage, type TranslationKey } from "../lib/LanguageContext";

interface SiteNavigationProps {
  variant?: "public" | "application";
  role?: UserRole;
  theme: ThemePreference;
  onThemeChange: () => void;
  isAuthenticated: boolean;
  isLoggingOut: boolean;
  onLogout: () => void;
}

export type ThemePreference = "light" | "dark";

const navigationLinks: { label: TranslationKey; href: string }[] = [
  { label: "nav.home", href: "#home" },
  { label: "nav.howItWorks", href: "#how-it-works" },
];

const applicationNavigationLinks: {
  label: TranslationKey;
  to: string;
  roles: readonly UserRole[];
}[] = [
  { label: "nav.dashboard", to: "/admin/dashboard", roles: ["ADMIN"] },
  { label: "nav.adminRequests", to: "/admin/requests", roles: ["ADMIN"] },
  { label: "nav.adminUsers", to: "/admin/users", roles: ["ADMIN"] },
  { label: "nav.adminReports", to: "/admin/reports", roles: ["ADMIN"] },
  { label: "nav.dashboard", to: "/app", roles: ["STUDENT", "STAFF"] },
  { label: "nav.technicianDashboard", to: "/technician/dashboard", roles: ["TECHNICIAN"] },
  { label: "nav.myRequests", to: "/requests", roles: ["STUDENT", "STAFF"] },
  { label: "nav.profile", to: "/profile", roles: approvedRoles },
];

function SiteNavigation({
  variant = "public",
  role,
  theme,
  onThemeChange,
  isAuthenticated,
  isLoggingOut,
  onLogout,
}: SiteNavigationProps) {
  const location = useLocation();
  const { language, setLanguage, t } = useLanguage();
  const isApplicationNavigation = variant === "application";

  return (
    <header className="site-header">
      {isApplicationNavigation ? (
        <Link className="site-brand" to="/app" aria-label={t("nav.brandDashboard")}>
          Campu<span>Fix</span>
        </Link>
      ) : (
        <a className="site-brand" href="#home" aria-label={t("nav.brandHome")}>
          Campu<span>Fix</span>
        </a>
      )}
      <nav className="site-nav" aria-label={t("nav.main")}>
        <ul className="site-nav-list">
          {isApplicationNavigation
            ? applicationNavigationLinks
                .filter(({ roles }) => role !== undefined && roles.includes(role))
                .map(({ label, to }) => (
                  <li key={to}>
                    <Link to={to} aria-current={location.pathname === to ? "page" : undefined}>
                      {t(label)}
                    </Link>
                  </li>
                ))
            : navigationLinks.map(({ label, href }) => (
                <li key={label}>
                  <a href={href} aria-current={label === "nav.home" ? "page" : undefined}>
                    {t(label)}
                  </a>
                </li>
              ))}
          {!isApplicationNavigation && isAuthenticated && (
            <li>
              <Link to="/profile" aria-current={location.pathname === "/profile" ? "page" : undefined}>
                {t("nav.profile")}
              </Link>
            </li>
          )}
        </ul>
      </nav>
      <div className="site-header-actions">
        {isAuthenticated && (
          <button
            className="logout-button"
            type="button"
            onClick={onLogout}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? t("nav.signingOut") : t("nav.logout")}
          </button>
        )}
        <button
          className="theme-toggle"
          type="button"
          onClick={onThemeChange}
          aria-label={t(theme === "light" ? "theme.switchToDark" : "theme.switchToLight")}
          aria-pressed={theme === "dark"}
        >
          {theme === "light" ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z" />
            </svg>
          )}
          <span className="theme-toggle-label">
            {theme === "light" ? t("theme.darkMode") : t("theme.lightMode")}
          </span>
        </button>
        <select
          className="language-toggle"
          aria-label={t("language.label")}
          value={language}
          onChange={(event) => setLanguage(event.target.value === "tr" ? "tr" : "en")}
        >
          <option value="en">EN</option>
          <option value="tr">TR</option>
        </select>
      </div>
    </header>
  );
}

export default SiteNavigation;
