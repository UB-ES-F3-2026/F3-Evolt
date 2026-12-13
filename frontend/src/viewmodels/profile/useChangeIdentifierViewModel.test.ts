import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useChangeIdentifierViewModel, type ChangeIdentifierDependencies } from './useChangeIdentifierViewModel'

function fakeDependencies(overrides: Partial<ChangeIdentifierDependencies> = {}) {
  return {
    requestIdentifierCode: vi.fn((identifier: string) => Promise.resolve(identifier.toLowerCase())),
    goToVerify: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
}

describe('useChangeIdentifierViewModel', () => {
  it('EPP-07: «Enviar codi» is disabled while the box is empty', () => {
    const viewModel = useChangeIdentifierViewModel(fakeDependencies())

    expect(viewModel.canSend.value).toBe(false)
    viewModel.identifier.value = '   '
    expect(viewModel.canSend.value).toBe(false)
    viewModel.identifier.value = 'a@b.cat'
    expect(viewModel.canSend.value).toBe(true)
  })

  it('EPP-10: asks for the code and goes to «Verifica\'l» with the identifier the server normalized', async () => {
    const dependencies = fakeDependencies()
    const viewModel = useChangeIdentifierViewModel(dependencies)
    viewModel.identifier.value = ' Usuari.Demo@Evolt.test '

    await viewModel.send()

    expect(dependencies.requestIdentifierCode).toHaveBeenCalledWith('Usuari.Demo@Evolt.test')
    expect(dependencies.goToVerify).toHaveBeenCalledWith('usuari.demo@evolt.test')
    expect(viewModel.isSending.value).toBe(false)
  })

  it.each([
    ['EPP-08', 'ALREADY_REGISTERED', 'Aquest email o telèfon ja té un compte.'],
    ['EPP-09', 'SAME_IDENTIFIER', 'Aquest ja és el teu email o telèfon.'],
    ['US-36, criterion 4', 'VALIDATION_ERROR', 'Les dades no són vàlides. Revisa-les i torna-ho a provar.'],
    ['EPP-16', 'NETWORK_ERROR', 'No hi ha connexió amb el servidor. Torna-ho a provar.'],
    ['EPP-17', 'INTERNAL_ERROR', "S'ha produït un error inesperat. Torna-ho a provar més tard."],
  ])('%s: a %s failure shows its text and does not leave the screen', async (_id, code, text) => {
    const dependencies = fakeDependencies({ requestIdentifierCode: () => Promise.reject({ code, message: 'x' }) })
    const viewModel = useChangeIdentifierViewModel(dependencies)
    viewModel.identifier.value = 'huabin@evolt.test'

    await viewModel.send()

    expect(viewModel.error.value).toBe(text)
    expect(dependencies.goToVerify).not.toHaveBeenCalled()
  })

  it('typing again clears the error', async () => {
    const viewModel = useChangeIdentifierViewModel(
      fakeDependencies({ requestIdentifierCode: () => Promise.reject({ code: 'SAME_IDENTIFIER', message: 'x' }) }),
    )
    viewModel.identifier.value = 'demo@evolt.test'
    await viewModel.send()

    viewModel.identifier.value = 'demo@evolt.tes'
    await nextTick()

    expect(viewModel.error.value).toBeNull()
  })
})
