import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  getCurrentProfile,
  updateCurrentProfile,
  type UserProfile,
} from "./profileApi";

function formatRole(role: string): string {
  return role
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function ProfilePage() {
  const { session } = useAuth();
  const accessToken = session?.access_token;
  const [profileResult, setProfileResult] = useState<{
    accessToken: string;
    profile?: UserProfile;
    error?: string;
  } | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [nameError, setNameError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let active = true;
    getCurrentProfile(accessToken)
      .then((currentProfile) => {
        if (active) {
          setProfileResult({ accessToken, profile: currentProfile });
          setDisplayName(currentProfile.displayName);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setProfileResult({
            accessToken,
            error:
              requestError instanceof TypeError
                ? "We couldn't connect to the profile service. Please try again."
                : requestError instanceof Error
                  ? requestError.message
                  : "We couldn't load your profile. Please try again.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [accessToken]);

  const currentProfileResult =
    profileResult?.accessToken === accessToken ? profileResult : null;
  const profile = currentProfileResult?.profile ?? null;
  const loading = Boolean(accessToken && !currentProfileResult);
  const loadError = currentProfileResult?.error;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError("");
    setSuccess("");

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setNameError("Display name must be between 2 and 100 characters.");
      return;
    }
    setNameError("");

    if (!accessToken) {
      setSaveError("Your session has expired. Please sign in again.");
      return;
    }

    setSaving(true);
    try {
      const updatedProfile = await updateCurrentProfile(accessToken, trimmedName);
      setProfileResult({ accessToken, profile: updatedProfile });
      setDisplayName(updatedProfile.displayName);
      setSuccess("Your profile has been updated.");
    } catch (requestError) {
      setSaveError(
        requestError instanceof TypeError
          ? "We couldn't connect to the profile service. Please try again."
          : requestError instanceof Error
            ? requestError.message
            : "We couldn't update your profile. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="page-main">
      <section className="profile-panel" aria-labelledby="profile-title">
        <h1 id="profile-title">Your profile</h1>
        {loading ? (
          <p className="backend-status" role="status">Loading your profile...</p>
        ) : !accessToken ? (
          <p className="form-error" role="alert">Your session has expired. Please sign in again.</p>
        ) : loadError ? (
          <p className="form-error" role="alert">{loadError}</p>
        ) : profile ? (
          <>
            <dl className="profile-details">
              <div>
                <dt>Email</dt>
                <dd>{profile.email}</dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>{formatRole(profile.role)}</dd>
              </div>
            </dl>
            <form onSubmit={handleSubmit} noValidate>
              <div className="form-field">
                <label htmlFor="profile-display-name">Display name</label>
                <input
                  id="profile-display-name"
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    setNameError("");
                    setSuccess("");
                  }}
                  minLength={2}
                  maxLength={100}
                  required
                  aria-invalid={Boolean(nameError)}
                  aria-describedby={nameError ? "profile-name-error" : undefined}
                />
                {nameError && (
                  <span className="field-error" id="profile-name-error">
                    {nameError}
                  </span>
                )}
              </div>
              {saveError && <p className="form-error" role="alert">{saveError}</p>}
              {success && <p className="form-success" role="status">{success}</p>}
              <button className="sign-in-button" type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </button>
            </form>
          </>
        ) : null}
      </section>
    </main>
  );
}

export default ProfilePage;
