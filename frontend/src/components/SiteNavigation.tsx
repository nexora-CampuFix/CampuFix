import { Link, useLocation } from "react-router-dom";

interface SiteNavigationProps {
  theme: ThemePreference;
  onThemeChange: () => void;
  isAuthenticated: boolean;
  isLoggingOut: boolean;
  onLogout: () => void;
}

export type ThemePreference = "light" | "dark";

const navigationLinks = [
  { label: "Home", href: "#home" },
  { label: "About Us", href: "#about" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Contact", href: "#contact" },
];

function SiteNavigation({
  theme,
  onThemeChange,
  isAuthenticated,
  isLoggingOut,
  onLogout,
}: SiteNavigationProps) {
  const location = useLocation();

  return (
    <header className="site-header">
      <a className="site-brand" href="#home" aria-label="CampuFix home">
        Campu<span>Fix</span>
      </a>
      <nav className="site-nav" aria-label="Main navigation">
        <ul className="site-nav-list">
          {navigationLinks.map(({ label, href }) => (
            <li key={label}>
              <a href={href} aria-current={label === "Home" ? "page" : undefined}>
                {label}
              </a>
            </li>
          ))}
          {isAuthenticated && (
            <li>
              <Link to="/profile" aria-current={location.pathname === "/profile" ? "page" : undefined}>
                Profile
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
            {isLoggingOut ? "Signing out..." : "Log out"}
          </button>
        )}
        <button
          className="theme-toggle"
          type="button"
          onClick={onThemeChange}
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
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
            {theme === "light" ? "Dark mode" : "Light mode"}
          </span>
        </button>
      </div>
    </header>
  );
}

export default SiteNavigation;
