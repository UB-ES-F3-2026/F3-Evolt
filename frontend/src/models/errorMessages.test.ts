import { describe, expect, it } from 'vitest'
import { isApiError } from './apiError'
import { messageForCode, toUserMessage } from './errorMessages'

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

  it.each([
    ['CURRENCY_EXISTS', 'Ja tens un subcompte en aquesta divisa.'],
    ['CURRENCY_NOT_SUPPORTED', 'Aquesta divisa no és a la llista de divises disponibles.'],
  ])('gives the currency code %s the text of US-25', (code, text) => {
    expect(toUserMessage({ code, message: 'x' })).toBe(text)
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
