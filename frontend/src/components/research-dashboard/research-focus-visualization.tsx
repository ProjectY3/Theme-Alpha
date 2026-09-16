export function ResearchFocusVisualization() {
  return (
    <div
      data-research-focus-visualization
      aria-hidden="true"
      className="research-focus-visualization"
    >
      <span data-signal-trace className="research-focus-trace research-focus-trace--upper" />
      <span data-signal-trace className="research-focus-trace research-focus-trace--middle" />
      <span data-signal-trace className="research-focus-trace research-focus-trace--lower" />
      <span data-focus-plane className="research-focus-plane" />
    </div>
  );
}
