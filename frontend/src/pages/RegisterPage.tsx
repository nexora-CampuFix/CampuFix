import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(
    null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setConfirmationMessage(null);
    setSubmitting(true);

    try {
      const result = await register({
        email,
        password,
        displayName: displayName.trim() || undefined
      });

      if (result.session) {
        navigate("/profile", { replace: true });
      } else {
        setConfirmationMessage(
          `Account created for ${result.profile.email} with role ${result.profile.role}. Please check your email if verification is enabled, or proceed to sign in.`
        );
      }
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Failed to register account."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-8 rounded-lg border border-slate-200 shadow-sm">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Student &amp; Staff Registration
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Create a CampuFix account to submit and track campus maintenance requests.
        </p>
        <div className="mt-2 inline-block px-2.5 py-0.5 rounded bg-indigo-50 border border-indigo-100 text-xs text-indigo-700 font-medium">
          Account Type: STUDENT / STAFF (Public Registration)
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="mb-4 p-3 rounded bg-rose-50 border border-rose-200 text-rose-700 text-sm"
        >
          {formError}
        </div>
      )}

      {confirmationMessage && (
        <div className="mb-4 p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          <p>{confirmationMessage}</p>
          <div className="mt-2">
            <Link
              to="/login"
              className="font-semibold text-emerald-900 underline"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      )}

      <form
        method="post"
        action="/api/v1/auth/register"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="register-name"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Full Name / Display Name
          </label>
          <input
            id="register-name"
            name="displayName"
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Alex Morgan"
            className="w-full min-h-12 px-3 py-2 border border-slate-300 rounded-md text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label
            htmlFor="register-email"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Email Address
          </label>
          <input
            id="register-email"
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
            htmlFor="register-password"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Password
          </label>
          <span
            id="register-password-hint"
            className="block text-xs text-slate-500 mb-1.5"
          >
            Minimum 8 characters required.
          </span>
          <input
            id="register-password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            aria-describedby="register-password-hint"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            className="w-full min-h-12 px-3 py-2 border border-slate-300 rounded-md text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-12 py-2 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50"
        >
          {submitting ? "Creating account..." : "Create Account"}
        </button>
      </form>

      <div className="mt-6 pt-4 border-t border-slate-100 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          to="/login"
          className="font-semibold text-indigo-600 hover:text-indigo-500"
        >
          Sign In
        </Link>
      </div>
    </div>
  );
};

