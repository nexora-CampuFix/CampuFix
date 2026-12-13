import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSupabaseClient, isSupabaseConfigured } from "../../../lib/supabase";
import { useLanguage, type TranslationKey } from "../../../lib/LanguageContext";

type VerificationStatus = "processing" | "success" | "error";

function getVerificationParams(): URLSearchParams {
  const queryParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const params = new URLSearchParams(queryParams);

  hashParams.forEach((value, key) => {
    if (!params.has(key)) {
      params.set(key, value);
    }
  });

  return params;
}

export function EmailVerificationPage() {
  const [status, setStatus] = useState<VerificationStatus>("processing");
  const [messageKey, setMessageKey] = useState<TranslationKey>("verification.processing");
  const { t } = useLanguage();

  useEffect(() => {
    let active = true;

    async function processVerification() {
      if (!isSupabaseConfigured()) {
        if (active) {
          setStatus("error");
          setMessageKey("verification.configMissing");
        }
        return;
      }

      const supabase = getSupabaseClient();
      const params = getVerificationParams();
      const callbackError = params.get("error_description") || params.get("error") || "";

      if (callbackError) {
        if (active) {
          setStatus("error");
          setMessageKey(callbackError.includes("expired") ? "verification.expired" : "verification.invalid");
        }
        return;
      }

      const hasCallbackParams =
        params.has("code") ||
        params.has("access_token") ||
        params.has("refresh_token") ||
        params.has("type");
      if (!hasCallbackParams) {
        if (active) {
          setStatus("error");
          setMessageKey("verification.noDetails");
        }
        return;
      }

      try {
        const code = params.get("code");
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (active) {
          if (data.session) {
            setStatus("success");
            setMessageKey("verification.successMessage");
            window.history.replaceState({}, document.title, "/verify-email");
          } else {
            setStatus("error");
            setMessageKey("verification.noSession");
          }
        }
      } catch (error) {
        if (active) {
          const description = error instanceof Error ? error.message : "";
          setStatus("error");
          setMessageKey(/expired/i.test(description) ? "verification.expired" : "verification.invalid");
        }
      }
    }

    void processVerification();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="page-main">
      <section
        className="authenticated-panel verification-state"
        aria-live="polite"
        aria-busy={status === "processing"}
      >
        <p className="verification-state__eyebrow">
          {status === "success"
            ? t("verification.confirmed")
            : status === "error"
              ? t("verification.unavailable")
              : t("verification.eyebrow")}
        </p>
        <h1>
          {status === "success"
            ? t("verification.complete")
            : status === "error"
              ? t("verification.checkLink")
              : t("verification.confirming")}
        </h1>
        <p>{t(messageKey)}</p>
        {status !== "processing" && (
          <Link className="route-status-link" to={status === "success" ? "/app" : "/login"}>
            {status === "success" ? t("verification.continue") : t("auth.returnToSignIn")}
          </Link>
        )}
      </section>
    </main>
  );
}
