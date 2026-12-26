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
          <span className="legend-swatch pulse">A<small>a</small></span> Label size = pulse (recent news attention)
        </li>
        <li>
          <span className="legend-swatch dashed" /> Dashed = draft / uncurated
        </li>
        <li>
          <span className="legend-swatch lifecycle" /> Red outline = halted / retired / recalled
        </li>
        <li>
          <span className="legend-swatch arrow">→</span> Arrow = relationship
          direction
        </li>
      </ul>
      <p className="filter-note">
        Circles with a number are clusters. Select one to open it, and ✕ to close it. A ring of colors shows the mix of entity types.{' '}
        {stableIslands ? 'A cluster between two conditions holds the entries they share. Labels of shared therapies list their targets; “study” marks investigation and * marks a source-scoped target.' : 'Each column is a year and each row a type or trial status.'}
        {' '}Select an entry for its links and sources; select empty space to reset.
      </p>
      {stableIslands && <p className="filter-note">Purple links = targets. Teal = procedure use. Gold links = corporate context. Dashed links = draft evidence; dotted links mark investigation, options and terminated agreements. A number on a link counts connected entries inside a closed cluster.</p>}
    </section>
  )
}
