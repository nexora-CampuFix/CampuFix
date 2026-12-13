import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../../components/ui/Button";
import { TextInput } from "../../components/ui/TextInput";
import { useLanguage } from "../../lib/LanguageContext";

function ProfilePage() {
  const { profile, profileLoading, profileError, updateProfile } = useAuth();
  const { t } = useLanguage();
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [nameError, setNameError] = useState("");
  const [success, setSuccess] = useState("");

  const shownDisplayName = displayName ?? profile?.displayName ?? "";
  const roleLabel = profile
    ? t(profile.role === "STUDENT" ? "role.student" : profile.role === "STAFF" ? "role.staff" : profile.role === "ADMIN" ? "role.admin" : "role.technician")
    : "";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError("");
    setSuccess("");

    const trimmedName = shownDisplayName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setNameError(t("profile.nameError"));
      return;
    }
    setNameError("");

    setSaving(true);
    try {
      const updatedProfile = await updateProfile(trimmedName);
      setDisplayName(updatedProfile.displayName);
      setSuccess(t("profile.updated"));
    } catch (requestError) {
      setSaveError(
        requestError instanceof TypeError
          ? t("profile.connectError")
          : requestError instanceof Error
            ? requestError.message
            : t("profile.updateError"),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-main">
      <section className="profile-panel" aria-labelledby="profile-title">
        <h1 id="profile-title">{t("profile.title")}</h1>
        {profileLoading ? (
          <p className="backend-status" role="status">{t("profile.loading")}</p>
        ) : profileError ? (
          <p className="form-error" role="alert">{profileError}</p>
        ) : profile ? (
          <>
            <dl className="profile-details sm:grid sm:grid-cols-2 sm:gap-4">
              <div>
                <dt>{t("profile.email")}</dt>
                <dd>{profile.email}</dd>
              </div>
              <div>
                <dt>{t("profile.role")}</dt>
                <dd>{roleLabel}</dd>
              </div>
            </dl>
            <form onSubmit={handleSubmit} noValidate>
              <TextInput
                id="profile-display-name"
                label={t("profile.displayName")}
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
                error={nameError || undefined}
              />
              {saveError && <p className="form-error" role="alert">{saveError}</p>}
              {success && <p className="form-success" role="status">{success}</p>}
              <Button
                variant="primary"
                type="submit"
                loading={saving}
                loadingLabel={t("profile.saving")}
              >
                {saving ? t("profile.saving") : t("profile.saveChanges")}
              </Button>
            </form>
          </>
        ) : null}
      </section>
    </div>
  );
}

export default ProfilePage;
