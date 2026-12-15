/**
 * The category the mock gives each movement, the way the backend does
 * (US-33, `backend/app/models/category.py`): first a keyword of the concept
 * compared as whole words (case and accents ignored), then the icon.
 * Incomes, pot contributions (icon `savings`) and exchanges have no category.
 */

import type { MovementJson } from '@/models/movement'
import { toCategory, type MovementCategory } from '@/models/movementCategory'
import { foldText } from './movementFilters'

// Same words as the backend, in its order: the first category with a keyword wins
// (so «gasolina» reads as Transport before «gas» reads as Casa). Already folded.
const KEYWORDS: ReadonlyArray<readonly [MovementCategory, readonly string[]]> = [
  ['food', ['restaurant', 'sopar', 'dinar', 'esmorzar', 'menu', 'cafeteria', 'cafe', 'fruiteria']],
  ['transport', ['taxi', 'tren', 'bitllet', 'abonament', 'bus', 'metro', 'gasolina']],
  ['shopping', ['supermercat', 'botiga', 'llibreria', 'roba']],
  ['home', ['lloguer', 'llum', 'aigua', 'gas', 'internet']],
  ['leisure', ['cinema', 'gimnas', 'concert', 'entrades']],
]

/** A word is a run of letters and digits between spaces and signs: «d'avió» → «d», «avio». */
const WORD = /[a-z0-9]+/g

/** The category of a movement of the account: `null` for incomes and pot contributions. */
export function categoryFor(
  concept: string,
  type: MovementJson['type'],
  icon: MovementJson['icon'],
): MovementCategory | null {
  if (type !== 'expense' || icon === 'savings') return null
  const words = new Set(foldText(concept).match(WORD) ?? [])
  const keyword = KEYWORDS.find(([, wordsOfCategory]) => wordsOfCategory.some((word) => words.has(word)))
  if (keyword) return keyword[0]
  // Icon fallback: these three icons are called like their category; the rest (`transfer`,
  // `other`) read as Altres.
  return toCategory(icon) ?? 'other'
}

/**
 * Whether a stored movement can be given a category at all (§18.1, the backend
 * `has_category`): only expenses of the main account, never a pot contribution
 * (icon `savings`). The type and the icon decide, never the stored `category`,
 * which is only a value. The one exception is a currency exchange — an expense
 * with icon `transfer` that the backend tells apart by its internal `kind` (§6),
 * so the store declares that same `kind` for it (§12.8) and it is refused too.
 */
export function canHaveCategory(movement: MovementJson, kind?: 'exchange'): boolean {
  return movement.type === 'expense' && movement.icon !== 'savings' && kind !== 'exchange'
}
