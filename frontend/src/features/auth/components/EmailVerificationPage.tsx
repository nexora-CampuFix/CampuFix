import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSupabaseClient, isSupabaseConfigured } from "../../../lib/supabase";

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
  const [message, setMessage] = useState("Confirming your email...");

  useEffect(() => {
    let active = true;

    async function processVerification() {
      if (!isSupabaseConfigured()) {
        if (active) {
          setStatus("error");
          setMessage("Email verification could not be completed because authentication is not configured.");
        }
        return;
      }

      const supabase = getSupabaseClient();
      const params = getVerificationParams();
      const callbackError =
        params.get("error_description") ||
        params.get("error") ||
        "";

      if (callbackError) {
        if (active) {
          setStatus("error");
          setMessage(
            callbackError.includes("expired")
              ? "This email verification link has expired. Request a new confirmation email before signing in."
              : "This email verification link is invalid or may already have been used.",
          );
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
          setMessage("No verification details were found in this link.");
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
            setMessage("Your email has been confirmed. You can now continue to CampuFix.");
            window.history.replaceState({}, document.title, "/verify-email");
          } else {
            setStatus("error");
            setMessage("The verification link could not establish a confirmed session. It may be invalid or expired.");
          }
        }
      } catch (error) {
        if (active) {
          const description =
            error instanceof Error
              ? error.message
              : "The verification link could not be processed.";
          setStatus("error");
          setMessage(
            /expired/i.test(description)
              ? "This email verification link has expired. Request a new confirmation email before signing in."
              : "This email verification link is invalid or may already have been used.",
          );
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
            ? "Email confirmed"
            : status === "error"
              ? "Verification unavailable"
              : "Email verification"}
        </p>
        <h1>
          {status === "success"
            ? "Verification Complete"
            : status === "error"
              ? "Check Your Link"
              : "Confirming Your Email"}
        </h1>
        <p>{message}</p>
        {status !== "processing" && (
          <Link className="route-status-link" to={status === "success" ? "/app" : "/login"}>
            {status === "success" ? "Continue to CampuFix" : "Return to sign in"}
          </Link>
        )}
      </section>
    </main>
  );
}
