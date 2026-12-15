import { describe, expect, it } from 'vitest'
import { isApiError } from './apiError'
import { AMOUNT_FORMAT_MESSAGE, amountErrorMessage, dialogMessage, messageForCode, toUserMessage } from './errorMessages'
import type { ApiErrorCode } from './apiError'

describe('amountErrorMessage (US-18 and US-35)', () => {
  it.each([
    ['', null],
    ['  ', null],
    ['30', null],
    ['150,00', null],
    ['0', "L'import ha de ser més gran que 0."],
    ['-5', "L'import ha de ser més gran que 0."],
    ['abc', AMOUNT_FORMAT_MESSAGE],
    ['150,01', 'La guardiola no té prou saldo per aquesta retirada.'],
  ])('reads %j with a limit of 150,00 € as %j', (typed, expected) => {
    expect(amountErrorMessage(typed, { limit: 15000, overLimit: 'INSUFFICIENT_POT_BALANCE' })).toBe(expected)
  })

  it('does not check the limit while it is unknown', () => {
    expect(amountErrorMessage('999999')).toBeNull()
  })

  it('reads every positive amount as over a limit of 0', () => {
    expect(amountErrorMessage('0,01', { limit: 0, overLimit: 'INSUFFICIENT_BALANCE' })).toBe('No tens prou saldo.')
  })

  it('adds how much can be withdrawn when the limit brings the amount (US-32, criterion 6)', () => {
    expect(
      amountErrorMessage('250,00', {
        limit: 20000,
        overLimit: 'WITHDRAWAL_OVER_CONTRIBUTION',
        details: { contributed: 20000 },
      }),
    ).toBe('Només pots retirar el que has aportat (200,00 €).')
  })

  it('keeps the short text of a shared pot when the amount is unknown (US-32)', () => {
    expect(amountErrorMessage('250,00', { limit: 20000, overLimit: 'WITHDRAWAL_OVER_CONTRIBUTION' })).toBe(
      'Només pots retirar el que has aportat.',
    )
  })
})

describe('toUserMessage', () => {
  it('gives each contract code its own text', () => {
    expect(toUserMessage({ code: 'INVALID_AMOUNT', message: 'x' })).toBe("L'import ha de ser més gran que 0.")
    expect(toUserMessage({ code: 'AMOUNT_OVER_LIMIT', message: 'x' })).toMatch(/màxim per recàrrega és de 500,00\s€/)
    expect(toUserMessage({ code: 'VALIDATION_ERROR', message: 'x' })).toMatch(/no són vàlides/)
    expect(toUserMessage({ code: 'NETWORK_ERROR', message: 'x' })).toMatch(/connexió/)
    expect(toUserMessage({ code: 'INTERNAL_ERROR', message: 'x' })).toMatch(/error inesperat/)
    expect(toUserMessage({ code: 'INVALID_POT_NAME', message: 'x' })).toBe('El nom de la guardiola no pot estar buit.')
    expect(toUserMessage({ code: 'INVALID_TARGET', message: 'x' })).toBe("L'objectiu ha de ser més gran que 0.")
  })

  it.each([
    ['WEAK_PASSWORD', 'La contrasenya ha de tenir 8 caràcters, una majúscula i un número.'],
    ['ALREADY_REGISTERED', 'Aquest email o telèfon ja té un compte.'],
    ['INVALID_CODE', 'El codi no és correcte o ha caducat.'],
    ['CODE_EXPIRED', 'El codi no és correcte o ha caducat.'],
    ['TOO_MANY_ATTEMPTS', 'Has fet massa intents. Demana un codi nou.'],
    ['INVALID_CREDENTIALS', "L'email, el telèfon o la contrasenya no són correctes."],
    ['ACCOUNT_LOCKED', 'Compte bloquejat durant 15 minuts.'],
    ['ACCOUNT_NOT_VERIFIED', "Has de verificar el compte abans d'iniciar sessió."],
    ['UNAUTHENTICATED', 'Cal iniciar sessió.'],
    ['SESSION_EXPIRED', "La sessió s'ha tancat per inactivitat."],
    ['RESET_LINK_EXPIRED', 'Aquest enllaç ha caducat.'],
  ])('gives the access code %s the text of docs/api.md §8.14', (code, text) => {
    expect(toUserMessage({ code, message: 'x' })).toBe(text)
  })

  it.each<[ApiErrorCode, string]>([
    ['WRONG_CURRENT_PASSWORD', 'La contrasenya actual no és correcta.'],
    ['SAME_PASSWORD', "La contrasenya nova ha de ser diferent de l'actual."],
    ['TOO_MANY_PASSWORD_ATTEMPTS', "La sessió s'ha tancat per massa intents."],
  ])('US-37: gives the password code %s the text of docs/api.md §22.8', (code, text) => {
    expect(messageForCode(code)).toBe(text)
    expect(isApiError({ code, message: 'x' })).toBe(true)
  })

  it.each([
    ['CURRENCY_EXISTS', 'Ja tens un subcompte en aquesta divisa.'],
    ['CURRENCY_NOT_SUPPORTED', 'Aquesta divisa no és a la llista de divises disponibles.'],
  ])('gives the currency code %s the text of US-25', (code, text) => {
    expect(toUserMessage({ code, message: 'x' })).toBe(text)
  })

  it.each<[ApiErrorCode, string]>([
    ['AUTO_CONTRIBUTION_EXISTS', "S'ha produït un error inesperat. Torna-ho a provar més tard."],
    ['AUTO_CONTRIBUTION_NOT_FOUND', "S'ha produït un error inesperat. Torna-ho a provar més tard."],
  ])('gives the auto contribution code %s the generic text of docs/api.md §19', (code, text) => {
    expect(messageForCode(code)).toBe(text)
  })

  it.each<[ApiErrorCode, string]>([
    ['INVALID_NAME', 'El nom no pot estar buit.'],
    ['SAME_IDENTIFIER', 'Aquest ja és el teu email o telèfon.'],
  ])('US-36: gives the profile code %s the text of docs/api.md §22.8', (code, text) => {
    expect(toUserMessage({ code, message: 'x' })).toBe(text)
    expect(isApiError({ code, message: 'x' })).toBe(true)
  })

  it('gives INSUFFICIENT_BALANCE the one text of P85, for every screen', () => {
    expect(toUserMessage({ code: 'INSUFFICIENT_BALANCE', message: 'x' })).toBe('No tens prou saldo.')
  })

  it('gives CATEGORY_NOT_ALLOWED (US-33) the generic unexpected-error text of §18.10', () => {
    expect(isApiError({ code: 'CATEGORY_NOT_ALLOWED', message: 'x' })).toBe(true)
    expect(messageForCode('CATEGORY_NOT_ALLOWED')).toBe(
      "S'ha produït un error inesperat. Torna-ho a provar més tard.",
    )
  })

  it.each([
    ['TOO_MANY_MEMBERS', 'Màxim 5 membres'],
    ['INVALID_INVITEES', 'Revisa els convidats.'],
    ['INVITATION_NOT_FOUND', 'Aquesta invitació ja no existeix.'],
    ['WITHDRAWAL_OVER_CONTRIBUTION', 'Només pots retirar el que has aportat.'],
    ['CREATOR_CANNOT_LEAVE', 'Qui ha creat la guardiola no la pot abandonar.'],
    ['AUTO_CONTRIBUTION_NOT_ALLOWED', 'Una guardiola compartida no pot tenir aportació automàtica.'],
  ])('gives the shared-pot code %s the text of docs/api.md §23.10', (code, text) => {
    expect(toUserMessage({ code, message: 'x' })).toBe(text)
  })

  it('says how much can be withdrawn, from details (US-32, criterion 6)', () => {
    const failure = { code: 'WITHDRAWAL_OVER_CONTRIBUTION', message: 'x', details: { contributed: 20000 } }

    expect(toUserMessage(failure)).toBe('Només pots retirar el que has aportat (200,00\u00a0€).')
  })

  it('still explains the withdrawal limit when details are missing', () => {
    expect(messageForCode('WITHDRAWAL_OVER_CONTRIBUTION')).toBe('Només pots retirar el que has aportat.')
  })

  it('says how much can still be topped up today, from details', () => {
    const failure = { code: 'DAILY_LIMIT_EXCEEDED', message: 'x', details: { remainingToday: 10000 } }
    expect(toUserMessage(failure)).toMatch(/límit diari.*Avui encara pots recarregar 100,00\s€\./)
  })

  it('still explains the daily limit when details are missing', () => {
    expect(messageForCode('DAILY_LIMIT_EXCEEDED')).toBe('Has superat el límit diari de recàrrega.')
  })

  it('names the currency of a subaccount that cannot pay, from details (US-28, docs/api.md §21.9)', () => {
    const failure = { code: 'INSUFFICIENT_SUBACCOUNT_BALANCE', message: 'x', details: { currency: 'USD' } }
    expect(toUserMessage(failure)).toBe('No tens prou saldo en USD.')
  })

  it('keeps a generic subaccount message when the details carry no currency', () => {
    expect(messageForCode('INSUFFICIENT_SUBACCOUNT_BALANCE')).toBe('No tens prou saldo en aquesta divisa.')
    expect(messageForCode('INSUFFICIENT_SUBACCOUNT_BALANCE', {})).toBe('No tens prou saldo en aquesta divisa.')
  })

  it('gives QUOTE_CHANGED the text of US-42 criteri 7', () => {
    expect(messageForCode('QUOTE_CHANGED')).toBe("El tipus de canvi ha canviat. Revisa l'import.")
  })

  it('never shows the text the backend sent', () => {
    const failure = { code: 'INVALID_AMOUNT', message: 'Text intern del servidor' }
    expect(toUserMessage(failure)).not.toContain('Text intern del servidor')
  })

  it('treats anything that is not a contract error as unexpected', () => {
    expect(toUserMessage(new Error('boom'))).toMatch(/error inesperat/)
    expect(toUserMessage({ detail: 'Not Found' })).toMatch(/error inesperat/)
    expect(toUserMessage(undefined)).toMatch(/error inesperat/)
  })
})

describe('dialogMessage (docs/api.md §18.10)', () => {
  // The exact formulas the two dialogs had inline before the rule gained one owner here
  // (Q10): the extraction must change no text, so every kind of failure is checked against
  // both originals, byte for byte.
  const budgetsDialogOriginal = (failure: unknown): string => {
    if (isApiError(failure) && (failure.code === 'INVALID_AMOUNT' || failure.code === 'NETWORK_ERROR')) {
      return messageForCode(failure.code)
    }
    return messageForCode('INTERNAL_ERROR')
  }
  const categoryDialogOriginal = (failure: unknown): string => {
    if (isApiError(failure) && failure.code === 'NETWORK_ERROR') return toUserMessage(failure)
    return messageForCode('INTERNAL_ERROR')
  }

  const BUDGETS_OWN = ['INVALID_AMOUNT', 'NETWORK_ERROR'] as const
  const CATEGORY_OWN = ['NETWORK_ERROR'] as const

  const failures: [string, unknown][] = [
    ['its own amount code', { code: 'INVALID_AMOUNT', message: 'x' }],
    ['its own connection code', { code: 'NETWORK_ERROR', message: 'x' }],
    ['a connection code carrying details', { code: 'NETWORK_ERROR', message: 'x', details: { remainingToday: 1000 } }],
    ['another contract code', { code: 'VALIDATION_ERROR', message: 'Text intern' }],
    ['the generic code', { code: 'INTERNAL_ERROR', message: 'x' }],
    ['the code of another screen', { code: 'MOVEMENT_NOT_FOUND', message: 'x' }],
    ['the code details can change', { code: 'DAILY_LIMIT_EXCEEDED', message: 'x', details: { remainingToday: 1000 } }],
    ['an unknown code', { code: 'NOT_A_CONTRACT_CODE', message: 'x' }],
    ['an object without a message', { code: 'VALIDATION_ERROR' }],
    ['a thrown Error', new Error('boom')],
    ['nothing at all', undefined],
    ['null', null],
  ]

  it.each(failures)('reads %s exactly as both dialogs did inline', (_, failure) => {
    expect(dialogMessage(failure, BUDGETS_OWN)).toBe(budgetsDialogOriginal(failure))
    expect(dialogMessage(failure, CATEGORY_OWN)).toBe(categoryDialogOriginal(failure))
  })

  it('gives each dialog its own codes and nothing else', () => {
    expect(dialogMessage({ code: 'INVALID_AMOUNT', message: 'x' }, BUDGETS_OWN)).toBe(
      "L'import ha de ser més gran que 0.",
    )
    expect(dialogMessage({ code: 'NETWORK_ERROR', message: 'x' }, BUDGETS_OWN)).toBe(
      'No hi ha connexió amb el servidor. Torna-ho a provar.',
    )
    // The category dialog has no amount of its own: it reads as an unexpected error.
    expect(dialogMessage({ code: 'INVALID_AMOUNT', message: 'x' }, CATEGORY_OWN)).toBe(
      messageForCode('INTERNAL_ERROR'),
    )
    expect(dialogMessage({ code: 'VALIDATION_ERROR', message: 'Text intern' }, BUDGETS_OWN)).toBe(
      messageForCode('INTERNAL_ERROR'),
    )
  })

  it('never shows the text the backend sent', () => {
    expect(dialogMessage({ code: 'INVALID_AMOUNT', message: 'Text intern del servidor' }, BUDGETS_OWN)).not.toContain(
      'Text intern del servidor',
    )
  })
})
