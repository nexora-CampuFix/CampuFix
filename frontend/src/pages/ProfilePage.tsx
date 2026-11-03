import React, { useState } from "react";
import { useAuth } from "../features/auth/AuthContext";
import { fetchAuthenticatedProfile } from "../lib/api";

export const ProfilePage: React.FC = () => {
  const { profile, logout, refreshProfile } = useAuth();
  const [verifying, setVerifying] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  if (!profile) {
    return null;
  }

  const handleVerifyToken = async () => {
    setVerifying(true);
    setVerifyMessage(null);
    setVerifyError(null);
    try {
      const freshProfile = await fetchAuthenticatedProfile();
      await refreshProfile();
      setVerifyMessage(
        `Backend verified JWT & returned trusted profile (${freshProfile.email}, role: ${freshProfile.role})`
      );
    } catch (err: unknown) {
      setVerifyError(
        err instanceof Error ? err.message : "Token verification failed"
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Authenticated User Profile
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Trusted CampuFix application profile loaded from PostgreSQL via{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">
              GET /api/v1/auth/me
            </code>
          </p>
        </div>
        <button
          onClick={() => void logout()}
          className="inline-flex items-center px-4 py-2 border border-rose-300 text-sm font-medium rounded-md text-rose-700 bg-rose-50 hover:bg-rose-100"
        >
          Sign Out
        </button>
      </div>

      <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3 bg-slate-50 rounded border border-slate-100">
            <span className="text-xs font-semibold uppercase text-slate-400 block">
              Display Name
            </span>
            <span className="font-medium text-slate-900 mt-1 block">
              {profile.displayName}
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-100">
            <span className="text-xs font-semibold uppercase text-slate-400 block">
              Email Address
            </span>
            <span className="font-medium text-slate-900 mt-1 block">
              {profile.email}
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-100">
            <span className="text-xs font-semibold uppercase text-slate-400 block">
              Trusted Application Role
            </span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 mt-1">
              {profile.role}
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-100">
            <span className="text-xs font-semibold uppercase text-slate-400 block">
              Account Status
            </span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 mt-1">
              {profile.accountStatus}
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-100">
            <span className="text-xs font-semibold uppercase text-slate-400 block">
              CampuFix Profile ID
            </span>
            <code className="text-xs text-slate-700 mt-1 block break-all">
              {profile.id}
            </code>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-100">
            <span className="text-xs font-semibold uppercase text-slate-400 block">
              Supabase Auth User ID
            </span>
            <code className="text-xs text-slate-700 mt-1 block break-all">
              {profile.authUserId}
            </code>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-500">
            Session persists across page refreshes via Supabase Auth session management.
          </div>
          <button
            onClick={() => void handleVerifyToken()}
            disabled={verifying}
            className="inline-flex items-center px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded shadow-sm disabled:opacity-50"
          >
            {verifying ? "Verifying..." : "Verify Protected API Request"}
          </button>
        </div>

        {verifyMessage && (
          <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
            {verifyMessage}
          </div>
        )}

        {verifyError && (
          <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {verifyError}
          </div>
        )}
      </div>
    </div>
  );
};

