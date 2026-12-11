// @vitest-environment jsdom
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Profile } from '@/models/profile'
import type { Later } from '@/viewmodels/useFlashNotice'
import { useEditProfileViewModel, type EditProfileDependencies } from './useEditProfileViewModel'

const demo: Profile = {
  id: 'usr-01',
  name: 'Usuari demo',
  username: 'demo',
  identifier: 'demo@evolt.test',
  identifierType: 'email',
}

function fakeDependencies(overrides: Partial<EditProfileDependencies> = {}) {
  return {
    getProfile: vi.fn(() => Promise.resolve(demo)),
    saveName: vi.fn((name: string) => Promise.resolve({ ...demo, name })),
    goToProfile: vi.fn(() => Promise.resolve()),
    later: vi.fn<Later>(),
    ...overrides,
  }
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

describe('useEditProfileViewModel', () => {
  it('EPP-01: loads the profile, with the name in the field and the avatar «UD»', async () => {
    const viewModel = useEditProfileViewModel(fakeDependencies())
    expect(viewModel.isLoading.value).toBe(true)

    await viewModel.load()

    expect(viewModel.profile.value).toEqual(demo)
    expect(viewModel.name.value).toBe('Usuari demo')
    expect(viewModel.avatar.value).toBe('UD')
    expect(viewModel.isLoading.value).toBe(false)
  })

  it('US-36, special cases: a profile without a name starts with an empty field, no error and the avatar of the @username', async () => {
    const viewModel = useEditProfileViewModel(
      fakeDependencies({ getProfile: () => Promise.resolve({ ...demo, name: null, username: 'buit' }) }),
    )

    await viewModel.load()

    expect(viewModel.name.value).toBe('')
    expect(viewModel.nameError.value).toBeNull()
    expect(viewModel.avatar.value).toBe('BU')
    expect(viewModel.canSave.value).toBe(false)
  })

  it('EPP-02: «Desar» is disabled until the name changes', async () => {
    const viewModel = useEditProfileViewModel(fakeDependencies())
    await viewModel.load()

    expect(viewModel.canSave.value).toBe(false)
    viewModel.name.value = 'Huabin Fu'
    expect(viewModel.canSave.value).toBe(true)
    viewModel.name.value = ' Usuari demo '
    expect(viewModel.canSave.value).toBe(false)
  })

  it('EPP-03: an empty name shows «El nom no pot estar buit.» and disables «Desar»', async () => {
    const viewModel = useEditProfileViewModel(fakeDependencies())
    await viewModel.load()

    viewModel.name.value = '   '

    expect(viewModel.nameError.value).toBe('El nom no pot estar buit.')
    expect(viewModel.canSave.value).toBe(false)
  })

  it('EPP-04: «Desar» saves the name without spaces and goes to «Perfil» with «Perfil actualitzat.»', async () => {
    const dependencies = fakeDependencies()
    const viewModel = useEditProfileViewModel(dependencies)
    await viewModel.load()
    viewModel.name.value = '  Huabin Fu '

    await viewModel.save()

    expect(dependencies.saveName).toHaveBeenCalledWith('Huabin Fu')
    expect(dependencies.goToProfile).toHaveBeenCalledWith('Perfil actualitzat.')
    expect(viewModel.isSaving.value).toBe(false)
  })

  it('EPP-02: saving with no change sends nothing', async () => {
    const dependencies = fakeDependencies()
    const viewModel = useEditProfileViewModel(dependencies)
    await viewModel.load()

    await viewModel.save()

    expect(dependencies.saveName).not.toHaveBeenCalled()
  })

  it.each([
    ['EPP-16', 'NETWORK_ERROR', 'No hi ha connexió amb el servidor. Torna-ho a provar.'],
    ['EPP-17', 'INTERNAL_ERROR', "S'ha produït un error inesperat. Torna-ho a provar més tard."],
  ])('%s: a %s failure shows its text under the button and stays on the screen', async (_id, code, text) => {
    const dependencies = fakeDependencies({ saveName: () => Promise.reject({ code, message: 'x' }) })
    const viewModel = useEditProfileViewModel(dependencies)
    await viewModel.load()
    viewModel.name.value = 'Huabin Fu'

    await viewModel.save()

    expect(viewModel.saveError.value).toBe(text)
    expect(dependencies.goToProfile).not.toHaveBeenCalled()
    viewModel.name.value = 'Huabin'
    await nextTick()
    expect(viewModel.saveError.value).toBeNull()
  })

  it('US-36: a failure to load shows its text and «Reintentar» loads again', async () => {
    const getProfile = vi
      .fn()
      .mockRejectedValueOnce({ code: 'INTERNAL_ERROR', message: 'x' })
      .mockResolvedValueOnce(demo)
    const viewModel = useEditProfileViewModel(fakeDependencies({ getProfile }))

    await viewModel.load()
    expect(viewModel.loadError.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")

    await viewModel.load()
    expect(viewModel.loadError.value).toBeNull()
    expect(viewModel.profile.value).toEqual(demo)
  })

  it('EPP-12: the notice left by «Verifica\'l» shows for 2 s and the profile loads', async () => {
    window.history.replaceState({ notice: 'Email actualitzat.' }, '')
    const later = vi.fn<Later>()
    const viewModel = useEditProfileViewModel(fakeDependencies({ later }))

    await viewModel.start()

    expect(viewModel.notice.value).toBe('Email actualitzat.')
    expect(later).toHaveBeenCalledWith(expect.any(Function), 2000)
    later.mock.calls[0][0]()
    expect(viewModel.notice.value).toBeNull()
    expect(viewModel.profile.value).toEqual(demo)
  })
})
