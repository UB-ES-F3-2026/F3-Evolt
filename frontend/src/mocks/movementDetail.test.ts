import { describe, expect, it } from 'vitest'
import { mockMovement, mockMovements, mockReportMovement, mockSetMovementCategory, mockTopup } from './index'
import { mockContribute } from './pots'

// The cases of docs/proves-moviments.md (D-xx and I-xx), against the mock.
describe('mockMovement', () => {
  it('gives a movement with counterparty, like the seed (D-01)', () => {
    expect(mockMovement('mov-29')).toMatchObject({
      concept: 'Bizum enviat',
      status: 'completed',
      counterparty: 'Núria Soler',
      reference: 'EVT-000029',
    })
  })

  it('gives the newest movement of the seed as pending and without counterparty (D-02)', () => {
    expect(mockMovement('mov-30')).toMatchObject({ status: 'pending', counterparty: null })
  })

  it('does not find a movement that does not exist (D-03, D-05)', () => {
    expect(() => mockMovement('mov-99')).toThrow()
    expect(() => mockMovement('abc')).toThrow()
    try {
      mockMovement('mov-99')
    } catch (failure) {
      expect(failure).toMatchObject({ code: 'MOVEMENT_NOT_FOUND' })
    }
  })

  it('gives a new movement as completed, with its own reference (D-07)', () => {
    const { movement } = mockTopup(100)

    expect(mockMovement(movement.id)).toEqual(movement)
    expect(movement).toMatchObject({ status: 'completed', counterparty: null, reference: 'EVT-000031' })
  })
})

describe('mockReportMovement', () => {
  function failureOf(action: () => unknown): unknown {
    try {
      action()
    } catch (failure) {
      return failure
    }
    return null
  }

  it('saves the description without the spaces at the ends, with a new id each time (I-01, I-08, I-09)', () => {
    const first = mockReportMovement('mov-30', '  No el reconec  ')
    const second = mockReportMovement('mov-30', 'Encara no el reconec')

    expect(first).toMatchObject({ id: 'rep-01', movementId: 'mov-30', description: 'No el reconec' })
    expect(second.id).toBe('rep-02')
  })

  it('rejects an empty or a too long description (I-03, I-04)', () => {
    expect(failureOf(() => mockReportMovement('mov-30', '   '))).toMatchObject({ code: 'INVALID_DESCRIPTION' })
    expect(failureOf(() => mockReportMovement('mov-30', 'a'.repeat(501)))).toMatchObject({
      code: 'INVALID_DESCRIPTION',
    })
  })

  it('checks the movement before the description (I-07)', () => {
    expect(failureOf(() => mockReportMovement('mov-99', ''))).toMatchObject({ code: 'MOVEMENT_NOT_FOUND' })
  })
})

// The seed has 7 «food» expenses; the paging is applied after the filter (§18.4).
describe('mockMovements · category filter (docs/api.md §18.4, US-33)', () => {
  it('filters before paging: two pages of «food» and an empty page after the end', () => {
    const first = mockMovements(0, 5, { category: 'food' })
    expect(first.items).toHaveLength(5)
    expect(first.nextOffset).toBe(5)
    expect(first.items.every(({ category }) => category === 'food')).toBe(true)

    const second = mockMovements(5, 5, { category: 'food' })
    expect(second.items).toHaveLength(2)
    expect(second.nextOffset).toBeNull()

    expect(mockMovements(7, 5, { category: 'food' })).toEqual({ items: [], nextOffset: null })
  })

  it('CTP-02 · the «home» filter gives only the seed movement that reads as Casa: «Lloguer»', () => {
    const page = mockMovements(0, 20, { category: 'home' })
    expect(page.items.map(({ concept }) => concept)).toEqual(['Lloguer'])
    expect(page.items.every(({ category }) => category === 'home')).toBe(true)
  })

  it('CTP-11 · category with `type: income` gives an empty page: the incomes have no category', () => {
    expect(mockMovements(0, 20, { category: 'food', type: 'income' })).toEqual({ items: [], nextOffset: null })
  })
})

describe('mockSetMovementCategory (docs/api.md §18.3, US-33)', () => {
  function failureOf(action: () => unknown): unknown {
    try {
      action()
    } catch (failure) {
      return failure
    }
    return null
  }

  it('checks the body first (§18.3): a bad category is a 422 even for an unknown movement', () => {
    expect(failureOf(() => mockSetMovementCategory('mov-99', 'technology' as never))).toMatchObject({
      code: 'VALIDATION_ERROR',
    })
  })

  it('does not find a movement that does not exist', () => {
    expect(failureOf(() => mockSetMovementCategory('mov-99', 'food'))).toMatchObject({ code: 'MOVEMENT_NOT_FOUND' })
  })

  it('rejects an income: it has no category', () => {
    const { movement } = mockTopup(100)
    expect(failureOf(() => mockSetMovementCategory(movement.id, 'food'))).toMatchObject({
      code: 'CATEGORY_NOT_ALLOWED',
    })
  })

  it('CT-16 · rejects a pot contribution: it has no category', () => {
    const { movement } = mockContribute('pot-01', { amount: 100 })
    expect(failureOf(() => mockSetMovementCategory(movement.id, 'food'))).toMatchObject({
      code: 'CATEGORY_NOT_ALLOWED',
    })
  })

  it('CTP-12 · saves the category on the stored movement, and the detail reads it afterwards', () => {
    expect(mockSetMovementCategory('mov-29', 'leisure')).toMatchObject({ id: 'mov-29', category: 'leisure' })
    expect(mockMovement('mov-29').category).toBe('leisure')
    // The list filters read the same stored category: the movement moves out of «Altres».
    expect(mockMovements(0, 50, { category: 'leisure' }).items.map(({ id }) => id)).toContain('mov-29')
    expect(mockMovements(0, 50, { category: 'other' }).items.map(({ id }) => id)).not.toContain('mov-29')
  })
})
