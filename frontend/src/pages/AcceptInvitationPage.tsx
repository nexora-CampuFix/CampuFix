import React, { useEffect, useId, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  acceptTechnicianInvitation,
  validateInvitationToken
} from "../lib/api";
import type { UserProfile, UserRole } from "../types/auth";

export const AcceptInvitationPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const baseId = useId();
  const initialToken = searchParams.get("token") ?? "";

  const [token, setToken] = useState(initialToken);
  const [validatedInvitation, setValidatedInvitation] = useState<{
    email: string;
    role: UserRole;
  } | null>(null);
  const [validating, setValidating] = useState(Boolean(initialToken));
  const [validateError, setValidateError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | undefined>(
    undefined
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdUser, setCreatedUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (!initialToken) return;
    let ignore = false;

    async function runInitialValidate() {
      setValidating(true);
      setValidateError(null);
      try {
        const res = await validateInvitationToken(initialToken);
        if (!ignore) {
          setValidatedInvitation(res);
        }
      } catch (err: unknown) {
        if (!ignore) {
          setValidateError(
            err instanceof Error
              ? err.message
              : "Invitation token is invalid or expired"
          );
        }
      } finally {
        if (!ignore) {
          setValidating(false);
        }
      }
    }

    void runInitialValidate();

    return () => {
      ignore = true;
    };
  }, [initialToken]);

  const handleManualValidate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setValidateError("Please enter an invitation token.");
      return;
    }
    setValidating(true);
    setValidateError(null);
    setValidatedInvitation(null);
    try {
      const res = await validateInvitationToken(trimmed);
      setValidatedInvitation(res);
    } catch (err: unknown) {
      setValidateError(
        err instanceof Error
          ? err.message
          : "Invitation token is invalid or expired"
      );
    } finally {
      setValidating(false);
    }
  };

  const handleAcceptSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);

    if (password.length < 8) {
      setPasswordError("Password must be at least 8 characters.");
      return;
    }
    setPasswordError(undefined);
    setSubmitting(true);

    try {
      const user = await acceptTechnicianInvitation({
        token: token.trim(),
        password,
        displayName: displayName.trim() || undefined
      });
      setCreatedUser(user);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Failed to accept technician invitation"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-8 rounded-lg border border-slate-200 shadow-sm space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Accept Technician Invitation
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Validate your single-use administrator invitation token and set your
          account password.
        </p>
      </div>

      {createdUser ? (
        <div
          role="status"
          aria-live="polite"
          className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm space-y-2"
        >
          <div className="font-semibold">
            Technician Account Activated Successfully
          </div>
          <p>
            Account <strong>{createdUser.email}</strong> ({createdUser.role}) is
            now active.
          </p>
          <div className="pt-2">
            <Link
              to="/login"
              className="inline-flex items-center px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              Proceed to Sign In
            </Link>
          </div>
        </div>
      ) : (
        <>
          <form
            method="get"
            action="/api/v1/auth/invitations/validate"
            onSubmit={(e) => void handleManualValidate(e)}
            className="space-y-3"
          >
            <div>
              <label
                htmlFor={`${baseId}-token`}
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Invitation Token <span className="text-rose-600">*</span>
              </label>
              <span
                id={`${baseId}-token-hint`}
                className="block text-xs text-slate-500 mb-1.5"
              >
                Paste the token from your invitation link if not pre-filled.
              </span>
              <input
                id={`${baseId}-token`}
                name="token"
                type="text"
                required
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                value={token}
                aria-describedby={`${baseId}-token-hint`}
                onChange={(e) => {
                  setToken(e.target.value);
                  setValidateError(null);
                }}
                className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={validating}
              className="w-full min-h-12 px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold disabled:opacity-50"
            >
              {validating ? "Validating Token..." : "Verify Invitation Token"}
            </button>
          </form>

          {validateError && (
            <div
              role="alert"
              className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs"
            >
              {validateError}
            </div>
          )}

          {validatedInvitation && (
            <form
              method="post"
              action="/api/v1/auth/invitations/accept"
              onSubmit={(e) => void handleAcceptSubmit(e)}
              noValidate
              className="space-y-4 pt-4 border-t border-slate-200"
            >
              <div className="p-3 rounded bg-indigo-50 border border-indigo-100 text-xs text-indigo-900">
                Verified invitation for{" "}
                <strong>{validatedInvitation.email}</strong> (Role:{" "}
                <strong>{validatedInvitation.role}</strong>)
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs"
                >
                  {submitError}
                </div>
              )}

              <div>
                <label
                  htmlFor={`${baseId}-display-name`}
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Display Name (Optional)
                </label>
                <input
                  id={`${baseId}-display-name`}
                  name="displayName"
                  type="text"
                  maxLength={100}
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-password`}
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Set Account Password <span className="text-rose-600">*</span>
                </label>
                <span
                  id={`${baseId}-password-hint`}
                  className="block text-xs text-slate-500 mb-1.5"
                >
                  Minimum 8 characters required.
                </span>
                <input
                  id={`${baseId}-password`}
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  aria-invalid={passwordError ? "true" : undefined}
                  aria-describedby={
                    passwordError
                      ? `${baseId}-password-hint ${baseId}-password-error`
                      : `${baseId}-password-hint`
                  }
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError(undefined);
                  }}
                  onBlur={(e) => {
                    if (e.target.value.length < 8) {
                      setPasswordError(
                        "Password must be at least 8 characters."
                      );
                    }
                  }}
                  className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 text-slate-900"
                />
                {passwordError && (
                  <p
                    id={`${baseId}-password-error`}
                    className="mt-1 text-xs font-medium text-rose-700"
                  >
                    {passwordError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-12 px-4 py-2.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {submitting
                  ? "Activating Technician Account..."
                  : "Activate Technician Account"}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
};
