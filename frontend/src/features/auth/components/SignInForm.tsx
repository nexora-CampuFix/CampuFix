import { useState, type FormEvent } from "react";
import type {
  RegistrationCredentials,
  RegistrationResult,
  SignInCredentials,
} from "../types";

interface SignInFormProps {
  onSignIn?: (credentials: SignInCredentials) => Promise<void>;
  onSignUp: (credentials: RegistrationCredentials) => Promise<RegistrationResult>;
  initialMode?: AuthMode;
}

type AuthMode = "sign-in" | "sign-up";
type FieldErrors = Partial<Record<"displayName" | "email" | "password", string>>;
type RegistrationView = "form" | "check-email" | "account-created";

function SignInForm({ onSignIn, onSignUp, initialMode = "sign-in" }: SignInFormProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<RegistrationCredentials["role"]>("STUDENT");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [registrationView, setRegistrationView] = useState<RegistrationView>("form");
  const [registeredEmail, setRegisteredEmail] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const errors: FieldErrors = {};
    if (mode === "sign-up" && displayName.trim().length < 2) {
      errors.displayName = "Enter at least 2 characters for your name.";
    } else if (mode === "sign-up" && displayName.trim().length > 100) {
      errors.displayName = "Your name cannot exceed 100 characters.";
    }

    if (!email.trim()) {
      errors.email = "Enter your university email address.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }

    if (!password) {
      errors.password = "Enter your password.";
    } else if (mode === "sign-up" && password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    } else if (mode === "sign-up" && password.length > 128) {
      errors.password = "Password cannot exceed 128 characters.";
    }

    setFieldErrors(errors);
    setFormError("");
    setFormMessage("");
    if (Object.keys(errors).length > 0) {
      return;
    }

    if (mode === "sign-in" && !onSignIn) {
      setFormError("Sign-in is not configured in this frontend yet.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === "sign-up") {
        const result = await onSignUp({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          role,
        });
        setRegisteredEmail(email.trim());
        setPassword("");
        setRegistrationView(
          result.emailConfirmationRequired ? "check-email" : "account-created",
        );
        setFormMessage("");
      } else {
        await onSignIn?.({ email: email.trim(), password });
      }
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : mode === "sign-up"
            ? "We couldn't create your account. Please try again."
            : "We couldn't sign you in. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setRegistrationView("form");
    setFormError("");
    setFormMessage("");
    setFieldErrors({});
  }

  if (registrationView === "check-email") {
    return (
      <section className="sign-in-panel verification-state" aria-labelledby="check-email-title">
        <p className="verification-state__eyebrow">Email confirmation required</p>
        <h2 id="check-email-title">Check Your Email</h2>
        <p>
          A confirmation link is required for <strong>{registeredEmail}</strong>.
          Use the link from Supabase email to confirm your address before signing in.
        </p>
        <button
          className="sign-in-button"
          type="button"
          onClick={() => changeMode("sign-in")}
        >
          Return to sign in
        </button>
      </section>
    );
  }

  if (registrationView === "account-created") {
    return (
      <section className="sign-in-panel verification-state" aria-labelledby="account-created-title">
        <p className="verification-state__eyebrow">Registration complete</p>
        <h2 id="account-created-title">Account Created</h2>
        <p>
          Your account for <strong>{registeredEmail}</strong> is ready. You can sign in now.
        </p>
        <button
          className="sign-in-button"
          type="button"
          onClick={() => changeMode("sign-in")}
        >
          Continue to sign in
        </button>
      </section>
    );
  }

  return (
    <form className="sign-in-panel" onSubmit={handleSubmit} noValidate>
      <div className="auth-mode-toggle" role="group" aria-label="Account action">
        <button
          className="auth-mode-button"
          type="button"
          aria-pressed={mode === "sign-in"}
          onClick={() => changeMode("sign-in")}
        >
          Sign in
        </button>
        <button
          className="auth-mode-button"
          type="button"
          aria-pressed={mode === "sign-up"}
          onClick={() => changeMode("sign-up")}
        >
          Sign up
        </button>
      </div>
      <h2>{mode === "sign-in" ? "Sign in" : "Create your account"}</h2>
      {mode === "sign-up" && (
        <>
          <div className="form-field">
            <label htmlFor="registration-name">Full name</label>
            <input
              id="registration-name"
              name="displayName"
              type="text"
              autoComplete="name"
              maxLength={100}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              aria-invalid={Boolean(fieldErrors.displayName)}
              aria-describedby={fieldErrors.displayName ? "name-error" : undefined}
              required
            />
            {fieldErrors.displayName && (
              <span className="field-error" id="name-error">
                {fieldErrors.displayName}
              </span>
            )}
          </div>
          <div className="form-field">
            <label htmlFor="registration-role">Account type</label>
            <select
              id="registration-role"
              name="role"
              value={role}
              onChange={(event) =>
                setRole(event.target.value === "STAFF" ? "STAFF" : "STUDENT")
              }
            >
              <option value="STUDENT">Student</option>
              <option value="STAFF">Staff</option>
            </select>
          </div>
        </>
      )}
      <div className="form-field">
        <label htmlFor="university-email">University email</label>
        <input
          id="university-email"
          name="email"
          type="email"
          autoComplete={mode === "sign-in" ? "username" : "email"}
          placeholder="name@university.edu"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? "email-error" : undefined}
          required
        />
        {fieldErrors.email && (
          <span className="field-error" id="email-error">
            {fieldErrors.email}
          </span>
        )}
      </div>
      <div className="form-field">
        <label htmlFor="account-password">Password</label>
        <div className="password-input-wrap">
          <input
            id="account-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "password-error" : undefined}
            required
          />
          <button
            className="password-visibility"
            type="button"
            onClick={() => setShowPassword((isVisible) => !isVisible)}
            aria-pressed={showPassword}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        {fieldErrors.password && (
          <span className="field-error" id="password-error">
            {fieldErrors.password}
          </span>
        )}
      </div>
      <button className="sign-in-button" type="submit" disabled={isSubmitting}>
        {isSubmitting
          ? mode === "sign-in"
            ? "Signing in..."
            : "Creating account..."
          : mode === "sign-in"
            ? "Sign in"
            : "Create account"}
      </button>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
      {formMessage && (
        <p className="form-message" role="status">
          {formMessage}
        </p>
      )}
    </form>
  );
}

export default SignInForm;
