import { Link } from "react-router-dom";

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
  return (
    <RouteStatusPage
      code="404"
      title="Page not found"
      message="The page you're looking for doesn't exist or may have moved."
      linkLabel="Return home"
      linkTo="/"
    />
  );
}
