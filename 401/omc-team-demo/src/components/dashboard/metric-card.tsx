export function MetricCard({ label, value, helper }: { label: string; value: string; helper?: string }) {
  return (
    <article className="metric-card">
      <p className="metric-label">{label}</p>
      <h3>{value}</h3>
      {helper ? <p className="muted">{helper}</p> : null}
    </article>
  );
}
