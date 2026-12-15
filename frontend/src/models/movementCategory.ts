/**
 * Movement category: closed list of docs/api.md §18.1. Only expenses have one;
 * incomes, pot contributions (icon `savings`) and exchanges read as `null`.
 */

export const CATEGORIES = ['food', 'transport', 'shopping', 'home', 'leisure', 'other'] as const

export type MovementCategory = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<MovementCategory, string> = {
  food: 'Menjar',
  transport: 'Transport',
  shopping: 'Compres',
  home: 'Casa',
  leisure: 'Oci',
  other: 'Altres',
}

/** «Totes» in the filters: no `category` sent, so every movement comes back. */
export type MovementCategoryFilter = MovementCategory | 'all'

export const MOVEMENT_CATEGORY_FILTER_LABELS: Record<MovementCategoryFilter, string> = {
  all: 'Totes',
  ...CATEGORY_LABELS,
}

export function toCategory(value: string | null | undefined): MovementCategory | null {
  return (CATEGORIES as readonly string[]).includes(value as string) ? (value as MovementCategory) : null
}
