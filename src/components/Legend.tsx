// Compact key for the visual encodings that the filter checkboxes don't cover.
export default function Legend({ stableIslands = false }: { stableIslands?: boolean }) {
  return (
    <section className="filter-group legend">
      <h3>Legend</h3>
      <ul className="legend-list">
        <li>
          <span className="legend-swatch node-size" /> Node size = connections
        </li>
        <li>
          <span className="legend-swatch dashed" /> Dashed = draft / uncurated
        </li>
        <li>
          <span className="legend-swatch lifecycle" /> Red outline = halted / retired / recalled
        </li>
      </ul>
      <p className="filter-note">
        {stableIslands ? 'Every shape is one entry. It sits with its first recorded condition; entries shared with other conditions are at the edge of that island.' : 'Every dot is one entry, stacked in its year. Each row is a type or trial status.'}
        {' '}Select an entry to bring in all of its connections, and one of those to continue. Drag an entry to move it; nothing else moves.
      </p>
      <p className="filter-note">Purple lines = recorded links. Teal = procedure use. Gold = corporate context. Dashed lines = draft evidence; dotted lines mark investigation, options and terminated agreements.</p>
    </section>
  )
}
