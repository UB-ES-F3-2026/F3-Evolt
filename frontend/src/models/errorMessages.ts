/**
 * The Catalan text a person sees for each error code (docs/api.md §5).
 * Every ViewModel goes through this module, so a code always reads the same.
 * The backend's `message` is never shown: the text comes from `code` and `details`.
 */

import { isApiError, type ApiError, type ApiErrorCode } from './apiError'
import { eurosToCents, formatCents } from './money'
import { MAX_REPORT_LENGTH } from './movementReport'
import { MAX_TOPUP_CENTS } from './topup'

const MESSAGES: Record<ApiErrorCode, string> = {
  INVALID_AMOUNT: "L'import ha de ser més gran que 0.",
  AMOUNT_OVER_LIMIT: `L'import màxim per recàrrega és de ${formatCents(MAX_TOPUP_CENTS)}.`,
  DAILY_LIMIT_EXCEEDED: 'Has superat el límit diari de recàrrega.',
  INVALID_POT_NAME: 'El nom de la guardiola no pot estar buit.',
  INVALID_TARGET: "L'objectiu ha de ser més gran que 0.",
  // One text for contribution, transfer and exchange (docs/api.md P85).
  INSUFFICIENT_BALANCE: 'No tens prou saldo.',
  INSUFFICIENT_POT_BALANCE: 'La guardiola no té prou saldo per aquesta retirada.',
  POT_NOT_FOUND: "No s'ha trobat la guardiola.",
  MOVEMENT_NOT_FOUND: "No s'ha trobat el moviment.",
  // §18.10 requires the generic text: the screen must not distinguish this code.
  CATEGORY_NOT_ALLOWED: "S'ha produït un error inesperat. Torna-ho a provar més tard.",
  RECIPIENT_NOT_FOUND: 'No hem trobat aquest destinatari.',
  SELF_TRANSFER: 'No et pots enviar diners a tu mateix.',
  // The screens say the limit itself (`transferLimitMessage`), read from GET /api/transfers/limit.
  TRANSFER_LIMIT_EXCEEDED: "Has superat el límit diari d'enviament.",
  SELF_REQUEST: 'No et pots demanar diners a tu mateix.',
  INVALID_CONCEPT: 'El concepte ha de tenir entre 1 i 140 caràcters.',
  REQUEST_NOT_FOUND: 'Aquesta sol·licitud ja no existeix.',
  REQUEST_NOT_PENDING: 'Només es poden cancel·lar les sol·licituds pendents.',
  INVALID_DESCRIPTION: `Explica què passa amb el moviment (com a màxim ${MAX_REPORT_LENGTH} caràcters).`,
  VALIDATION_ERROR: 'Les dades no són vàlides. Revisa-les i torna-ho a provar.',
  INTERNAL_ERROR: "S'ha produït un error inesperat. Torna-ho a provar més tard.",
  NETWORK_ERROR: 'No hi ha connexió amb el servidor. Torna-ho a provar.',
  WEAK_PASSWORD: 'La contrasenya ha de tenir 8 caràcters, una majúscula i un número.',
  ALREADY_REGISTERED: 'Aquest email o telèfon ja té un compte.',
  INVALID_CODE: 'El codi no és correcte o ha caducat.',
  CODE_EXPIRED: 'El codi no és correcte o ha caducat.',
  TOO_MANY_ATTEMPTS: 'Has fet massa intents. Demana un codi nou.',
  // Generic on purpose (US-03): it must not say whether the account exists.
  INVALID_CREDENTIALS: "L'email, el telèfon o la contrasenya no són correctes.",
  ACCOUNT_LOCKED: 'Compte bloquejat durant 15 minuts.',
  ACCOUNT_NOT_VERIFIED: "Has de verificar el compte abans d'iniciar sessió.",
  UNAUTHENTICATED: 'Cal iniciar sessió.',
  SESSION_EXPIRED: "La sessió s'ha tancat per inactivitat.",
  RESET_LINK_EXPIRED: 'Aquest enllaç ha caducat.',
  // Multi-currency (docs/api.md §12.10): the literals of US-25 and US-26.
  CURRENCY_EXISTS: 'Ja tens un subcompte en aquesta divisa.',
  CURRENCY_NOT_SUPPORTED: 'Aquesta divisa no és a la llista de divises disponibles.',
  SUBACCOUNT_NOT_FOUND: "No s'ha trobat el subcompte.",
  MAIN_ACCOUNT_NOT_DELETABLE: 'El compte en euros no es pot eliminar.',
  SUBACCOUNT_NOT_EMPTY: 'Només pots eliminar un subcompte amb saldo 0.',
  // Currency exchange (US-27, docs/api.md §12.7).
  AMOUNT_TOO_SMALL: "L'import és massa petit per canviar.",
  SAME_CURRENCY: 'Origen i destí no poden ser el mateix subcompte.',
  // Auto contribution (US-21 and US-41, docs/api.md §19).
  AUTO_CONTRIBUTION_EXISTS: "S'ha produït un error inesperat. Torna-ho a provar més tard.",
  AUTO_CONTRIBUTION_NOT_FOUND: "S'ha produït un error inesperat. Torna-ho a provar més tard.",
  // Shared pots (US-32, docs/api.md §23.10). `TOO_MANY_MEMBERS` uses the screen text
  // of «Nova guardiola» (the same one the user search shows), not §5's longer prose.
  // The 5 is `MAX_POT_MEMBERS` of `pot.ts`.
  TOO_MANY_MEMBERS: 'Màxim 5 membres',
  INVALID_INVITEES: 'Revisa els convidats.',
  INVITATION_NOT_FOUND: 'Aquesta invitació ja no existeix.',
  WITHDRAWAL_OVER_CONTRIBUTION: 'Només pots retirar el que has aportat.',
  // No screen shows it: whoever created the pot never gets «Abandonar» (criterion 8).
  CREATOR_CANNOT_LEAVE: 'Qui ha creat la guardiola no la pot abandonar.',
  AUTO_CONTRIBUTION_NOT_ALLOWED: 'Una guardiola compartida no pot tenir aportació automàtica.',
  // Split expenses (US-30, docs/api.md §17.8).
  INVALID_SHARE: 'Cada part ha de ser més gran que 0.',
  SHARES_DO_NOT_MATCH: 'La suma de les parts ha de ser igual al total.',
  // Payment in currency (US-28, docs/api.md §21.9): the subaccount's currency comes in `details`.
  INSUFFICIENT_SUBACCOUNT_BALANCE: 'No tens prou saldo en aquesta divisa.',
  QUOTE_CHANGED: "El tipus de canvi ha canviat. Revisa l'import.",
  // Following a split expense (US-31, docs/api.md §17.8).
  SPLIT_NOT_FOUND: 'No hem trobat aquesta despesa dividida.',
  PART_NOT_FOUND: 'Aquest usuari no forma part de la despesa.',
  PART_NOT_RESENDABLE: 'Només es pot tornar a enviar una part rebutjada o caducada.',
  // Editing the profile (US-36, docs/api.md §22.8).
  INVALID_NAME: 'El nom no pot estar buit.',
  SAME_IDENTIFIER: 'Aquest ja és el teu email o telèfon.',
  // Changing the password (US-37, docs/api.md §22.8).
  WRONG_CURRENT_PASSWORD: 'La contrasenya actual no és correcta.',
  SAME_PASSWORD: "La contrasenya nova ha de ser diferent de l'actual.",
  TOO_MANY_PASSWORD_ATTEMPTS: "La sessió s'ha tancat per massa intents.",
}

export function messageForCode(code: ApiErrorCode, details?: ApiError['details']): string {
  const remainingToday = details?.remainingToday
  if (code === 'DAILY_LIMIT_EXCEEDED' && remainingToday !== undefined) {
    return `${MESSAGES.DAILY_LIMIT_EXCEEDED} Avui encara pots recarregar ${formatCents(remainingToday)}.`
  }
  // The screen says how much can come out, from the amount the backend sent (§23.6).
  const contributed = details?.contributed
  if (code === 'WITHDRAWAL_OVER_CONTRIBUTION' && contributed !== undefined) {
    return `Només pots retirar el que has aportat (${formatCents(contributed)}).`
  }
  const currency = details?.currency
  if (code === 'INSUFFICIENT_SUBACCOUNT_BALANCE' && currency !== undefined) {
    return `No tens prou saldo en ${currency}.`
  }
  return MESSAGES[code]
}

/** For anything a service rejected with; unknown failures read as an unexpected error. */
export function toUserMessage(failure: unknown): string {
  return isApiError(failure) ? messageForCode(failure.code, failure.details) : MESSAGES.INTERNAL_ERROR
}

/**
 * The text under the buttons of a save dialog (docs/api.md §18.10): each dialog passes the
 * few codes with its own text (`ownCodes`); every other failure — `VALIDATION_ERROR`
 * included — reads as an unexpected error, so the screen never distinguishes codes it
 * cannot act on. Decided by `code`, never by the message the server sent.
 */
export function dialogMessage(failure: unknown, ownCodes: readonly ApiErrorCode[]): string {
  if (isApiError(failure) && ownCodes.includes(failure.code)) {
    return messageForCode(failure.code, failure.details)
  }
  return messageForCode('INTERNAL_ERROR')
}

/** An amount typed in euros that is not a number with at most 2 decimals (top-up, pot target). */
export const AMOUNT_FORMAT_MESSAGE = 'Escriu un import en euros, amb 2 decimals com a màxim.'

/** The most that can move out of an account, and the code whose text explains going over it. */
export interface AmountLimit {
  /** In cents. */
  limit: number
  /**
   * `INSUFFICIENT_BALANCE` for the main account, `INSUFFICIENT_POT_BALANCE` for a pot,
   * `WITHDRAWAL_OVER_CONTRIBUTION` for a shared one.
   */
  overLimit: ApiErrorCode
  /** What the text of `overLimit` shows, e.g. `contributed` (docs/api.md §23.6). */
  details?: ApiError['details']
}

/**
 * Why an amount typed in euros cannot be used, or null if it can. The backend owns the
 * rule (docs/api.md §9.4, §11.2 and §18.7); the screens repeat it only to answer before
 * sending. A screen with no maximum (budget, auto contribution) just omits the
 * constraint; otherwise `limit` is the most that can move (the main balance to
 * contribute, the pot balance to withdraw) and going over it reads as `overLimit`.
 * An empty field is not an error yet: the button just stays disabled.
 */
export function amountErrorMessage(typed: string, limit?: AmountLimit | null): string | null {
  const text = typed.trim()
  if (text === '') return null
  // eurosToCents only reads digits, so a minus sign would read as a format error: US-18 asks for this text.
  if (text.startsWith('-')) return messageForCode('INVALID_AMOUNT')
  const cents = eurosToCents(text)
  if (cents === null) return AMOUNT_FORMAT_MESSAGE
  if (cents <= 0) return messageForCode('INVALID_AMOUNT')
  if (limit !== undefined && limit !== null && cents > limit.limit) {
    return messageForCode(limit.overLimit, limit.details)
  }
  return null
}

/**
 * The exchange's own shortfall text (US-27): the shared `INSUFFICIENT_BALANCE`
 * message speaks of a pot contribution, which is wrong on «Canviar» and on the
 * summary. Decided from the code, never from the message.
 */
export const EXCHANGE_INSUFFICIENT_BALANCE_MESSAGE = 'No tens prou saldo'
