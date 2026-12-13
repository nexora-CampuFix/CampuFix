import SignInForm from "../auth/components/SignInForm";
import type {
  RegistrationCredentials,
  RegistrationResult,
  SignInCredentials,
} from "../auth/types";
import { useLanguage } from "../../lib/LanguageContext";

interface HomePageProps {
  backendStatus: string;
  onSignIn: (credentials: SignInCredentials) => Promise<void>;
  onSignUp: (credentials: RegistrationCredentials) => Promise<RegistrationResult>;
  authMode?: "sign-in" | "sign-up";
}

export function HomePage({
  backendStatus,
  onSignIn,
  onSignUp,
  authMode = "sign-in",
}: HomePageProps) {
  const { t } = useLanguage();

  return (
    <main className="page-main">
      <section className="hero" id="home" aria-label={t("home.aria")}>
        <div className="hero-corner hero-corner--left" aria-hidden="true">
          <span className="corner-stripe--gold" />
          <span className="corner-stripe--blue" />
        </div>
        <img
          className="hero-logo"
          src="/campufix-logo-white.png"
          alt="CampuFix — Report · Track · Resolve"
        />
        <div className="hero-corner hero-corner--right" aria-hidden="true">
          <span className="corner-stripe--gold" />
          <span className="corner-stripe--blue" />
        </div>
      </section>

      <section className="intro" id="about">
        <h1>{t("home.heading")}</h1>
        <p>
          {t("home.description")}
        </p>
      </section>

      <section aria-label={t("home.auth")}>
        <SignInForm
          key={authMode}
          onSignIn={onSignIn}
          onSignUp={onSignUp}
          initialMode={authMode}
        />
      </section>
      <p className="backend-status" role="status" aria-live="polite">
        {backendStatus}
      </p>
    </main>
  );
}
