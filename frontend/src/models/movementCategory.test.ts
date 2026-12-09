import { describe, expect, it } from 'vitest'
import { CATEGORIES, CATEGORY_LABELS, MOVEMENT_CATEGORY_FILTER_LABELS, toCategory } from './movementCategory'

describe('the closed list of categories (docs/api.md §18.1)', () => {
  it('holds the six categories in the contract order', () => {
    expect(CATEGORIES).toEqual(['food', 'transport', 'shopping', 'home', 'leisure', 'other'])
  })

  it('labels them in Catalan, in the same order', () => {
    expect(CATEGORIES.map((category) => CATEGORY_LABELS[category])).toEqual([
      'Menjar',
      'Transport',
      'Compres',
      'Casa',
      'Oci',
      'Altres',
    ])
  })

  it('labels the filter buttons with «Totes» first', () => {
    expect(Object.keys(MOVEMENT_CATEGORY_FILTER_LABELS)).toEqual(['all', ...CATEGORIES])
    expect(MOVEMENT_CATEGORY_FILTER_LABELS.all).toBe('Totes')
  })
})

describe('toCategory', () => {
  it('keeps a category of the closed list', () => {
    expect(toCategory('food')).toBe('food')
    expect(toCategory('other')).toBe('other')
  })

  it('reads an unknown value as null, never as a guess', () => {
    expect(toCategory('travel')).toBeNull()
  })

  it('reads a missing value as null', () => {
    expect(toCategory(null)).toBeNull()
    expect(toCategory(undefined)).toBeNull()
  })
})
