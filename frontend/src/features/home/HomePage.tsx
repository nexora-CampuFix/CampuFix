import SignInForm from "../auth/components/SignInForm";
import type {
  RegistrationCredentials,
  RegistrationResult,
  SignInCredentials,
} from "../auth/types";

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
  return (
    <main className="page-main">
      <section className="hero" id="home" aria-label="CampuFix">
        <div className="hero-corner hero-corner--left" aria-hidden="true">
          <span className="corner-stripe--gold" />
          <span className="corner-stripe--blue" />
        </div>
        <img
          className="hero-logo"
          src="/campufix%20logo.png"
          alt="CampuFix — Report · Track · Resolve"
        />
        <div className="hero-corner hero-corner--right" aria-hidden="true">
          <span className="corner-stripe--gold" />
          <span className="corner-stripe--blue" />
        </div>
      </section>

      <section className="intro" id="about">
        <h1>Building a better campus, together.</h1>
        <p>
          Report maintenance issues, track your requests and help create a safer,
          more comfortable university environment. All in one place.
        </p>
      </section>

      <section aria-label="Sign in or sign up">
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
