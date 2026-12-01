import { describe, expect, it } from 'vitest'
import type { MovementJson } from '@/models/movement'
import type { MovementCategory } from '@/models/movementCategory'
// `./index` owns the mock store and seeds it at module scope; loading it first keeps the
// circular chain `movementCategory → movementFilters → index` from calling `categoryFor`
// while its `foldText` import is still uninitialized.
import './index'
import { canHaveCategory, categoryFor } from './movementCategory'

/** A stored movement to feed `canHaveCategory`; only the `category` matters to it. */
function storedMovement(fields: Partial<MovementJson> = {}): MovementJson {
  return {
    id: 'mov-99',
    amount: 1000,
    concept: 'Concepte',
    date: '2026-11-01T18:42:00+01:00',
    type: 'expense',
    icon: 'other',
    category: 'other',
    counterparty: null,
    status: 'completed',
    reference: 'EVT-000099',
    ...fields,
  }
}

// The mock port of the backend `automatic_category` (US-33, `backend/app/models/category.py`).
describe('categoryFor', () => {
  // CT-21: a keyword inside a longer word does not count — the words of the concept
  // are compared whole, without capitals or accents (P109).
  it.each<{ case: string; concept: string }>([
    { case: '«tren» inside «Entrenament»', concept: 'Entrenament personal' },
    { case: 'a concept with no keyword at all', concept: 'Material ordinari' },
    { case: '«llum» inside «Llumins»', concept: 'Llumins' },
    { case: '«bus» inside «Autobús»', concept: 'Autobús' },
    { case: '«restaurant» inside «restaurants»', concept: 'Restaurants del port' },
  ])('reads $case as «other», never as a category (CT-21)', ({ concept }) => {
    expect(categoryFor(concept, 'expense', 'other')).toBe('other')
  })

  it.each<{ case: string; concept: string; category: MovementCategory }>([
    // P109: «gasolina» is a transport keyword, so it wins before «gas» could read as home.
    { case: '«Gasolina»', concept: 'Gasolina', category: 'transport' },
    { case: '«Factura del gas»', concept: 'Factura del gas', category: 'home' },
  ])('reads $case as $category: the first category of the list with a keyword wins (P109)', ({
    concept,
    category,
  }) => {
    expect(categoryFor(concept, 'expense', 'other')).toBe(category)
  })

  it.each<{ icon: MovementJson['icon']; category: MovementCategory }>([
    { icon: 'food', category: 'food' },
    { icon: 'transport', category: 'transport' },
    { icon: 'shopping', category: 'shopping' },
    { icon: 'transfer', category: 'other' },
    { icon: 'other', category: 'other' },
  ])('without a keyword, an icon $icon gives $category', ({ icon, category }) => {
    expect(categoryFor('Pagament amb targeta', 'expense', icon)).toBe(category)
  })

  it('gives no category to an income, even with a keyword in the concept', () => {
    expect(categoryFor('Sopar', 'income', 'food')).toBeNull()
  })

  it('gives no category to a pot contribution, even with a keyword in the concept', () => {
    expect(categoryFor('Aportació supermercat', 'expense', 'savings')).toBeNull()
  })
})

// §18.1, the backend `has_category`: only expenses, never a pot contribution nor an exchange.
describe('canHaveCategory', () => {
  it('allows a normal expense', () => {
    expect(canHaveCategory(storedMovement({ category: 'food' }))).toBe(true)
  })

  it.each<{ case: string; fields: Partial<MovementJson> }>([
    { case: 'an income', fields: { type: 'income', icon: 'salary', category: null } },
    { case: 'a pot contribution', fields: { type: 'expense', icon: 'savings', category: null } },
    // The exchange stores its movement with an explicit `category: null` (§12.8, §18.1).
    { case: 'an exchange', fields: { type: 'expense', icon: 'transfer', category: null } },
  ])('refuses $case', ({ fields }) => {
    expect(canHaveCategory(storedMovement(fields))).toBe(false)
  })
})
