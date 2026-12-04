/** Matches the HTML startup screen while route bundles or session checks load. */
export function Loading() {
  return (
    <div className="mv-startup" role="status" aria-live="polite">
      <span className="mv-startup__mark" aria-hidden="true">
        <img src="/icons/meghvault-logo.svg" width={52} height={52} alt="" />
      </span>
      <strong>MeghVault</strong>
      <span className="mv-startup__label">Loading…</span>
      <span className="mv-startup__progress" aria-hidden="true" />
    </div>
  );
}
