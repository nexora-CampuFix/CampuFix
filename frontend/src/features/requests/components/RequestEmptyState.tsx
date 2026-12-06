export function RequestEmptyState() {
  return (
    <section className="request-empty-state" role="status" aria-labelledby="request-empty-title">
      <div className="request-empty-state__icon" aria-hidden="true">
        <svg viewBox="0 0 48 48" focusable="false">
          <path d="M14 6h14l8 8v27H14z" />
          <path d="M28 6v9h8M20 24h10M20 30h10M20 36h6" />
        </svg>
      </div>
      <h2 id="request-empty-title">No requests yet</h2>
      <p>You have not submitted any maintenance requests. Requests you submit will appear here.</p>
    </section>
  );
}
