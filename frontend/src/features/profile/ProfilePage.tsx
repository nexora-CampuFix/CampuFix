import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";

function formatRole(role: string): string {
  return role
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function ProfilePage() {
  const { profile, profileLoading, profileError, updateProfile } = useAuth();
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [nameError, setNameError] = useState("");
  const [success, setSuccess] = useState("");

  const shownDisplayName = displayName ?? profile?.displayName ?? "";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError("");
    setSuccess("");

    const trimmedName = shownDisplayName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setNameError("Display name must be between 2 and 100 characters.");
      return;
    }
    setNameError("");

    setSaving(true);
    try {
      const updatedProfile = await updateProfile(trimmedName);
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
    <div className="page-main">
      <section className="profile-panel" aria-labelledby="profile-title">
        <h1 id="profile-title">Your profile</h1>
        {profileLoading ? (
          <p className="backend-status" role="status">Loading your profile...</p>
        ) : profileError ? (
          <p className="form-error" role="alert">{profileError}</p>
        ) : profile ? (
          <>
            <dl className="profile-details sm:grid sm:grid-cols-2 sm:gap-4">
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
                  className="focus-visible:ring-2 focus-visible:ring-campu-blue"
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  value={shownDisplayName}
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
    </div>
  );
}

export default ProfilePage;
