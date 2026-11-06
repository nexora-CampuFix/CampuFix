import React from "react";
import { Link, Outlet } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";

export const Layout: React.FC = () => {
  const { profile, loading, logout } = useAuth();

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-indigo-900 text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Link to="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded bg-indigo-500 flex items-center justify-center font-bold text-white shadow">
                CF
              </div>
              <span className="text-xl font-bold tracking-tight text-white">
                CampuFix
              </span>
            </Link>
            <span className="hidden sm:inline-block text-xs bg-indigo-800 text-indigo-200 px-2.5 py-0.5 rounded-full font-medium">
              Maintenance Management
            </span>
          </div>

          <nav className="flex items-center space-x-3">
            <Link
              to="/"
              className="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-indigo-800 transition"
            >
              System Status
            </Link>

            {!loading && profile ? (
              <>
                <Link
                  to="/requests"
                  className="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-indigo-800 transition"
                >
                  Requests
                </Link>
                <Link
                  to="/reference-data"
                  className="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-indigo-800 transition"
                >
                  Reference Data
                </Link>
                {profile.role === "ADMIN" && (
                  <Link
                    to="/admin/users"
                    className="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-indigo-800 transition"
                  >
                    Users &amp; Technicians
                  </Link>
                )}
                <Link
                  to="/profile"
                  className="px-3 py-1.5 rounded-md text-sm font-medium bg-indigo-800 hover:bg-indigo-700 transition"
                >
                  My Profile ({profile.role})
                </Link>
                <button
                  onClick={() => void logout()}
                  className="px-3 py-1.5 rounded-md text-sm font-medium text-indigo-100 hover:bg-indigo-800 transition"
                >
                  Sign Out
                </button>
              </>
            ) : (
              !loading && (
                <>
                  <Link
                    to="/login"
                    className="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-indigo-800 transition"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    className="px-3 py-1.5 rounded-md text-sm font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
                  >
                    Register
                  </Link>
                </>
              )
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>

      <footer className="bg-white border-t border-slate-200 py-6 text-sm text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row justify-between items-center gap-4">
          <p>
            © {new Date().getFullYear()} CampuFix — Campus Maintenance Management
            System
          </p>
          <p className="text-xs text-slate-400">
            Frontend API Integration Phase (P09)
          </p>
        </div>
      </footer>
    </div>
  );
};
