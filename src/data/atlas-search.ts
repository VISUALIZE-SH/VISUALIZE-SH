/** Order label matches: the exact name, then names starting with the query, then the rest in catalog order. */
export function rankLabelMatches<T extends { node: { label: string } }>(matches: T[], query: string): T[] {
  const rank = ({ node }: T) => {
    const label = node.label.toLowerCase()
    return label === query ? 0 : label.startsWith(query) ? 1 : 2
  }
  return [...matches].sort((a, b) => rank(a) - rank(b))
}
