// Pure reads and edits of a national team's document: the new nation and the fields the editor does not know.
import type { Doc } from '../core/types.ts'
import { isDoc } from '../core/values.ts'
import { NATION_KEYS, SOURCE_KEYS, TROPHY_KEYS } from './schema-values.ts'

/** The smallest valid document of a new national team. */
export const newNationDoc = (): Doc => ({})

function pickUnknown(obj: Doc, known: readonly string[]): Doc {
  const out: Doc = {}
  for (const key of Object.keys(obj)) if (!known.includes(key)) out[key] = obj[key]
  return out
}

function setIfAny(target: Doc, key: string, value: Doc): void {
  if (Object.keys(value).length > 0) target[key] = value
}

function unknownRows(list: unknown, known: readonly string[]): Doc {
  const out: Doc = {}
  if (!Array.isArray(list)) return out
  list.forEach((row, index) => {
    if (!isDoc(row)) return
    const unknown = pickUnknown(row, known)
    if (Object.keys(unknown).length > 0) out[String(index)] = unknown
  })
  return out
}

/** The fields of a national team the editor does not know, and whatever `extensions` holds, for the read-only block. */
export function unknownFieldsOfNation(doc: Doc): Doc {
  const result: Doc = {}
  for (const key of Object.keys(doc)) {
    if (key === 'extensions' || NATION_KEYS.includes(key)) continue
    result[key] = doc[key]
  }
  if (Object.hasOwn(doc, 'extensions')) result.extensions = doc.extensions
  setIfAny(result, 'trophies', unknownRows(doc.trophies, TROPHY_KEYS))
  setIfAny(result, 'sources', unknownRows(doc.sources, SOURCE_KEYS))
  return result
}
