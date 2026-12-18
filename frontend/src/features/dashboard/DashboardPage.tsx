import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../../lib/LanguageContext";
import { Navigate } from "react-router-dom";

export function DashboardPage() {
  const { session, profile } = useAuth();
  const { t } = useLanguage();

  if (profile?.role === "ADMIN") {
    return <Navigate to="/admin/dashboard" replace />;
  }
  if (profile?.role === "TECHNICIAN") {
    return <Navigate to="/technician/dashboard" replace />;
  }

  return (
    <div className="page-main">
      <section className="authenticated-panel" aria-label={t("dashboard.account")}>
        <h1>{t("dashboard.welcome")}</h1>
        <p>{t("dashboard.signedIn", { email: session?.user.email ?? "" })}</p>
      </section>
    </div>
  );
}
