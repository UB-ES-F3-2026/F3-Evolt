import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { Profile } from '@/models/profile'
import { useVerifyIdentifierViewModel, type VerifyIdentifierDependencies } from './useVerifyIdentifierViewModel'

const changed: Profile = {
  id: 'usr-01',
  name: 'Usuari demo',
  username: 'demo',
  identifier: 'usuari.demo@evolt.test',
  identifierType: 'email',
}

function fakeDependencies(overrides: Partial<VerifyIdentifierDependencies> = {}) {
  return {
    identifier: 'usuari.demo@evolt.test' as string | null,
    changeIdentifier: vi.fn(() => Promise.resolve(changed)),
    requestIdentifierCode: vi.fn(() => Promise.resolve('usuari.demo@evolt.test')),
    goToEditProfile: vi.fn(() => Promise.resolve()),
    goToChangeIdentifier: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
}

function failing(code: string) {
  return vi.fn(() => Promise.reject({ code, message: 'x' }))
}

describe('useVerifyIdentifierViewModel', () => {
  it('EPP-10: shows the identifier to verify and six digits', () => {
    const viewModel = useVerifyIdentifierViewModel(fakeDependencies())

    expect(viewModel.identifier).toBe('usuari.demo@evolt.test')
    expect(viewModel.codeLength).toBe(6)
  })

  it('opened directly, with no identifier, it goes back to «Canviar l\'email o el telèfon»', async () => {
    const dependencies = fakeDependencies({ identifier: null })
    const viewModel = useVerifyIdentifierViewModel(dependencies)

    await viewModel.start()
    await viewModel.submit()

    expect(dependencies.goToChangeIdentifier).toHaveBeenCalledTimes(1)
    expect(dependencies.changeIdentifier).not.toHaveBeenCalled()
  })

  it('the sixth digit does not send the code: «Verificar» does, and only with 6 digits', async () => {
    const dependencies = fakeDependencies()
    const viewModel = useVerifyIdentifierViewModel(dependencies)

    viewModel.code.value = '04821'
    await nextTick()
    expect(viewModel.canSubmit.value).toBe(false)
    expect(await viewModel.submit()).toBe(false)

    viewModel.code.value = '048213'
    await nextTick()
    expect(dependencies.changeIdentifier).not.toHaveBeenCalled()
    expect(viewModel.canSubmit.value).toBe(true)
  })

  it('EPP-12: the right code goes to «Editar el perfil» with «Email actualitzat.»', async () => {
    const dependencies = fakeDependencies()
    const viewModel = useVerifyIdentifierViewModel(dependencies)
    viewModel.code.value = '048213'

    await viewModel.submit()

    expect(dependencies.changeIdentifier).toHaveBeenCalledWith('usuari.demo@evolt.test', '048213')
    expect(dependencies.goToEditProfile).toHaveBeenCalledWith('Email actualitzat.')
  })

  it('EPP-14: a phone goes to «Editar el perfil» with «Telèfon actualitzat.»', async () => {
    const dependencies = fakeDependencies({
      changeIdentifier: () => Promise.resolve({ ...changed, identifier: '+34612345678', identifierType: 'phone' }),
    })
    const viewModel = useVerifyIdentifierViewModel(dependencies)
    viewModel.code.value = '048213'

    await viewModel.submit()

    expect(dependencies.goToEditProfile).toHaveBeenCalledWith('Telèfon actualitzat.')
  })

  it('EPP-11: a wrong code shows «El codi no és correcte o ha caducat.», empties the boxes and does not lock', async () => {
    const viewModel = useVerifyIdentifierViewModel(fakeDependencies({ changeIdentifier: failing('INVALID_CODE') }))
    viewModel.code.value = '000000'

    await viewModel.submit()

    expect(viewModel.error.value).toBe('El codi no és correcte o ha caducat.')
    expect(viewModel.code.value).toBe('')
    expect(viewModel.isLocked.value).toBe(false)
  })

  it('EPP-15: TOO_MANY_ATTEMPTS locks the boxes with its text', async () => {
    const dependencies = fakeDependencies({ changeIdentifier: failing('TOO_MANY_ATTEMPTS') })
    const viewModel = useVerifyIdentifierViewModel(dependencies)
    viewModel.code.value = '000000'

    await viewModel.submit()

    expect(viewModel.isLocked.value).toBe(true)
    expect(viewModel.error.value).toBe('Has fet massa intents. Demana un codi nou.')
    // Even a full code does not send while locked.
    viewModel.code.value = '123456'
    await nextTick()
    expect(viewModel.canSubmit.value).toBe(false)
    expect(await viewModel.submit()).toBe(false)
  })

  it('EPP-16 and EPP-17: a network or server failure shows its text', async () => {
    const viewModel = useVerifyIdentifierViewModel(fakeDependencies({ changeIdentifier: failing('NETWORK_ERROR') }))
    viewModel.code.value = '000000'

    await viewModel.submit()

    expect(viewModel.error.value).toBe('No hi ha connexió amb el servidor. Torna-ho a provar.')
  })

  it('«Envia\'m un codi nou» asks again, unlocks, empties the boxes and says «T\'hem enviat un codi nou.»', async () => {
    const dependencies = fakeDependencies({ changeIdentifier: failing('TOO_MANY_ATTEMPTS') })
    const viewModel = useVerifyIdentifierViewModel(dependencies)
    viewModel.code.value = '000000'
    await viewModel.submit()

    await viewModel.resend()

    expect(dependencies.requestIdentifierCode).toHaveBeenCalledWith('usuari.demo@evolt.test')
    expect(viewModel.isLocked.value).toBe(false)
    expect(viewModel.error.value).toBeNull()
    expect(viewModel.notice.value).toBe("T'hem enviat un codi nou.")
    expect(viewModel.isResending.value).toBe(false)
  })

  it('a failed «Envia\'m un codi nou» shows its text', async () => {
    const viewModel = useVerifyIdentifierViewModel(fakeDependencies({ requestIdentifierCode: failing('INTERNAL_ERROR') }))

    await viewModel.resend()

    expect(viewModel.error.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
  })

  it('typing clears the error and the notice', async () => {
    const viewModel = useVerifyIdentifierViewModel(fakeDependencies())
    await viewModel.resend()

    viewModel.code.value = '1'
    await nextTick()

    expect(viewModel.notice.value).toBeNull()
  })
})
