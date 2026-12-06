import { useAuth } from "../auth/AuthContext";

export function DashboardPage() {
  const { session } = useAuth();

  return (
    <div className="page-main">
      <section className="authenticated-panel" aria-label="Your CampuFix account">
        <h1>Welcome to CampuFix</h1>
        <p>You are signed in as {session?.user.email}.</p>
      </section>
    </div>
  );
}
