// Ranks a picker's matches: names starting with the query first, then an exact or starting code, then the rest.
import { fold } from './filters.ts'

/** Orders matches of `query` without dropping any: name prefix, then exact or prefix code, then the others. */
export function rankMatches<T>(
  query: string,
  items: readonly T[],
  textOf: (item: T) => { name: string; code: string },
): T[] {
  const q = fold(query.trim())
  if (q === '') return [...items]
  const rank = (item: T): number => {
    const { name, code } = textOf(item)
    const foldedName = fold(name)
    const foldedCode = fold(code)
    if (foldedName.startsWith(q)) return 0
    if (foldedCode === q || foldedCode.startsWith(q)) return 1
    return 2
  }
  return items
    .map((item, index) => ({ item, index, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item)
}
