import React, { useId, useState } from "react";
import { useAuth } from "../features/auth/AuthContext";
import {
  fetchAuthenticatedProfile,
  updateOwnProfileDisplayName
} from "../lib/api";

export const ProfilePage: React.FC = () => {
  const { profile, logout, refreshProfile } = useAuth();
  const baseId = useId();
  const [verifying, setVerifying] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [editedDisplayName, setEditedDisplayName] = useState<string | null>(
    null
  );
  const displayName = editedDisplayName ?? profile?.displayName ?? "";
  const [displayNameError, setDisplayNameError] = useState<string | undefined>(
    undefined
  );
  const [savingName, setSavingName] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!profile) {
    return null;
  }

  const validateDisplayName = (value: string): string | undefined => {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      return "Display name must be at least 2 characters.";
    }
    if (trimmed.length > 100) {
      return "Display name must not exceed 100 characters.";
    }
    return undefined;
  };

  const handleUpdateDisplayName = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    setSaveSuccess(null);
    setSaveError(null);
    const err = validateDisplayName(displayName);
    if (err) {
      setDisplayNameError(err);
      return;
    }
    setDisplayNameError(undefined);
    setSavingName(true);

    try {
      const updated = await updateOwnProfileDisplayName(displayName.trim());
      await refreshProfile();
      setEditedDisplayName(null);
      setSaveSuccess(`Display name updated to "${updated.displayName}".`);
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error ? err.message : "Failed to update display name"
      );
    } finally {
      setSavingName(false);
    }
  };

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

      {/* Update Own Display Name Form */}
      <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Update Display Name
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Updates your profile name via{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded">
              PATCH /api/v1/users/me
            </code>{" "}
            (role and account status remain read-only).
          </p>
        </div>

        <form
          method="post"
          action="/api/v1/users/me"
          onSubmit={(e) => void handleUpdateDisplayName(e)}
          noValidate
          className="space-y-4 max-w-md"
        >
          <div>
            <label
              htmlFor={`${baseId}-display-name`}
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              Display Name <span className="text-rose-600">*</span>
            </label>
            <span
              id={`${baseId}-display-name-hint`}
              className="block text-xs text-slate-500 mb-1.5"
            >
              Between 2 and 100 characters.
            </span>
            <input
              id={`${baseId}-display-name`}
              name="displayName"
              type="text"
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              value={displayName}
              aria-invalid={displayNameError ? "true" : undefined}
              aria-describedby={
                displayNameError
                  ? `${baseId}-display-name-hint ${baseId}-display-name-error`
                  : `${baseId}-display-name-hint`
              }
              onChange={(e) => {
                setEditedDisplayName(e.target.value);
                if (displayNameError) setDisplayNameError(undefined);
              }}
              onBlur={(e) => {
                const err = validateDisplayName(e.target.value);
                if (err) setDisplayNameError(err);
              }}
              className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 text-slate-900"
            />
            {displayNameError && (
              <p
                id={`${baseId}-display-name-error`}
                className="mt-1 text-xs font-medium text-rose-700"
              >
                {displayNameError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={savingName}
            className="min-h-12 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {savingName ? "Saving Changes..." : "Save Display Name"}
          </button>
        </form>

        <div role="status" aria-live="polite">
          {saveSuccess && (
            <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              {saveSuccess}
            </div>
          )}
        </div>

        {saveError && (
          <div
            role="alert"
            className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs"
          >
            {saveError}
          </div>
        )}
      </div>
    </div>
  );
};

