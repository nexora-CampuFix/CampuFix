import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fromPath =
    (location.state as { from?: { pathname?: string } })?.from?.pathname ||
    "/profile";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      await login({ email, password });
      navigate(fromPath, { replace: true });
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Failed to log in. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-8 rounded-lg border border-slate-200 shadow-sm">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Sign In to CampuFix</h1>
        <p className="text-sm text-slate-600 mt-1">
          Access campus maintenance services and view your requests.
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="mb-4 p-3 rounded bg-rose-50 border border-rose-200 text-rose-700 text-sm"
        >
          {formError}
        </div>
      )}

      <form
        method="post"
        action="/api/v1/auth/login"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Email Address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full min-h-12 px-3 py-2 border border-slate-300 rounded-md text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full min-h-12 px-3 py-2 border border-slate-300 rounded-md text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-12 py-2 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50"
        >
          {submitting ? "Signing in..." : "Sign In"}
        </button>
      </form>

      <div className="mt-6 pt-4 border-t border-slate-100 text-center text-sm text-slate-600 space-y-2">
        <div>
          Don&apos;t have an account?{" "}
          <Link
            to="/register"
            className="font-semibold text-indigo-600 hover:text-indigo-500"
          >
            Register as Student / Staff
          </Link>
        </div>
        <div className="text-xs text-slate-500">
          Have a technician invitation token?{" "}
          <Link
            to="/accept-invitation"
            className="font-semibold text-indigo-600 hover:text-indigo-500"
          >
            Accept Invitation
          </Link>
        </div>
      </div>
    </div>
  );
};

