import { Link } from "react-router-dom";
import { useLanguage } from "../lib/LanguageContext";

interface RouteStatusPageProps {
  code: string;
  title: string;
  message: string;
  linkLabel: string;
  linkTo: string;
}

export function RouteStatusPage({
  code,
  title,
  message,
  linkLabel,
  linkTo,
}: RouteStatusPageProps) {
  return (
    <main className="page-main">
      <section className="authenticated-panel" aria-labelledby="route-status-title">
        <p className="backend-status">{code}</p>
        <h1 id="route-status-title">{title}</h1>
        <p>{message}</p>
        <Link className="route-status-link" to={linkTo}>{linkLabel}</Link>
      </section>
    </main>
  );
}

export function NotFoundPage() {
  const { t } = useLanguage();

  return (
    <RouteStatusPage
      code="404"
      title={t("route.notFound")}
      message={t("route.notFoundMessage")}
      linkLabel={t("route.returnHome")}
      linkTo="/"
    />
  );
}
