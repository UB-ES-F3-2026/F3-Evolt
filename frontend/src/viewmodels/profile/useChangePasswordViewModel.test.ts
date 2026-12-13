import { describe, expect, it, vi } from 'vitest'
import { useChangePasswordViewModel, type ChangePasswordDependencies } from './useChangePasswordViewModel'

function fakeDependencies(overrides: Partial<ChangePasswordDependencies> = {}) {
  return {
    changePassword: vi.fn(() => Promise.resolve({ status: 'ok' as const })),
    goToProfile: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
}

function filledViewModel(dependencies: ChangePasswordDependencies) {
  const viewModel = useChangePasswordViewModel(dependencies)
  viewModel.currentPassword.value = 'Evolt2026'
  viewModel.newPassword.value = 'Platja2026'
  viewModel.repeatPassword.value = 'Platja2026'
  return viewModel
}

function failingChange(code: string) {
  return vi.fn(() => Promise.reject({ code, message: 'x' }))
}

describe('useChangePasswordViewModel', () => {
  it('US-37, criterion 2 and CCP-02: the button waits for the three fields', () => {
    const viewModel = useChangePasswordViewModel(fakeDependencies())
    expect(viewModel.canSubmit.value).toBe(false)

    viewModel.currentPassword.value = 'Evolt2026'
    viewModel.newPassword.value = 'Platja2026'
    expect(viewModel.canSubmit.value).toBe(false)

    viewModel.repeatPassword.value = 'Platja2026'
    expect(viewModel.canSubmit.value).toBe(true)
  })

  it('US-37, criterion 6 and CCP-08: changes it and goes back to «Perfil» with the notice', async () => {
    const dependencies = fakeDependencies()
    const viewModel = filledViewModel(dependencies)

    expect(await viewModel.submit()).toBe(true)

    expect(dependencies.changePassword).toHaveBeenCalledWith({ currentPassword: 'Evolt2026', newPassword: 'Platja2026' })
    expect(dependencies.goToProfile).toHaveBeenCalledWith('Contrasenya canviada.')
    expect(viewModel.isSubmitting.value).toBe(false)
  })

  it('US-37, criterion 3 and CCP-03: a weak new password shows the rule and is not sent', async () => {
    const dependencies = fakeDependencies()
    const viewModel = filledViewModel(dependencies)
    viewModel.newPassword.value = 'platja2026'
    viewModel.repeatPassword.value = 'platja2026'

    expect(await viewModel.submit()).toBe(false)

    expect(viewModel.newPasswordError.value).toBe('La contrasenya ha de tenir 8 caràcters, una majúscula i un número.')
    expect(dependencies.changePassword).not.toHaveBeenCalled()
  })

  it('US-37, criterion 3 and CCP-04: two different new passwords show «Les contrasenyes no coincideixen» and are not sent', async () => {
    const dependencies = fakeDependencies()
    const viewModel = filledViewModel(dependencies)
    viewModel.repeatPassword.value = 'Platja2025'

    expect(await viewModel.submit()).toBe(false)

    expect(viewModel.repeatPasswordError.value).toBe('Les contrasenyes no coincideixen')
    expect(viewModel.newPasswordError.value).toBeNull()
    expect(dependencies.changePassword).not.toHaveBeenCalled()
  })

  it('US-37, criterion 3 and CCP-05: a new password equal to the current one is not sent', async () => {
    const dependencies = fakeDependencies()
    const viewModel = filledViewModel(dependencies)
    viewModel.newPassword.value = 'Evolt2026'
    viewModel.repeatPassword.value = 'Evolt2026'

    expect(await viewModel.submit()).toBe(false)

    expect(viewModel.newPasswordError.value).toBe("La contrasenya nova ha de ser diferent de l'actual.")
    expect(dependencies.changePassword).not.toHaveBeenCalled()
  })

  it('US-37, criterion 4 and CCP-06: a wrong current password shows its message and empties the field', async () => {
    const viewModel = filledViewModel(fakeDependencies({ changePassword: failingChange('WRONG_CURRENT_PASSWORD') }))

    expect(await viewModel.submit()).toBe(false)

    expect(viewModel.currentPasswordError.value).toBe('La contrasenya actual no és correcta.')
    expect(viewModel.currentPassword.value).toBe('')
    expect(viewModel.canSubmit.value).toBe(false)
  })

  it('US-37, criterion 3: WEAK_PASSWORD and SAME_PASSWORD from the server show under «Contrasenya nova»', async () => {
    const weak = filledViewModel(fakeDependencies({ changePassword: failingChange('WEAK_PASSWORD') }))
    await weak.submit()
    expect(weak.newPasswordError.value).toBe('La contrasenya ha de tenir 8 caràcters, una majúscula i un número.')

    const same = filledViewModel(fakeDependencies({ changePassword: failingChange('SAME_PASSWORD') }))
    await same.submit()
    expect(same.newPasswordError.value).toBe("La contrasenya nova ha de ser diferent de l'actual.")
  })

  it('US-37, criterion 5 and CCP-07: TOO_MANY_PASSWORD_ATTEMPTS shows nothing here: the closed session redirects', async () => {
    const dependencies = fakeDependencies({ changePassword: failingChange('TOO_MANY_PASSWORD_ATTEMPTS') })
    const viewModel = filledViewModel(dependencies)

    expect(await viewModel.submit()).toBe(false)

    expect(viewModel.submitError.value).toBeNull()
    expect(viewModel.currentPasswordError.value).toBeNull()
    expect(dependencies.goToProfile).not.toHaveBeenCalled()
  })

  it.each([
    ['INTERNAL_ERROR', "S'ha produït un error inesperat. Torna-ho a provar més tard."],
    ['NETWORK_ERROR', 'No hi ha connexió amb el servidor. Torna-ho a provar.'],
  ])('US-37, criterion 9 and CCP-11: %s shows its text under the button', async (code, text) => {
    const dependencies = fakeDependencies({ changePassword: failingChange(code) })
    const viewModel = filledViewModel(dependencies)

    expect(await viewModel.submit()).toBe(false)

    expect(viewModel.submitError.value).toBe(text)
    expect(dependencies.goToProfile).not.toHaveBeenCalled()
    expect(viewModel.isSubmitting.value).toBe(false)
  })

  it('an unknown failure reads as an unexpected error', async () => {
    const viewModel = filledViewModel(fakeDependencies({ changePassword: vi.fn(() => Promise.reject(new Error('boom'))) }))

    await viewModel.submit()

    expect(viewModel.submitError.value).toBe("S'ha produït un error inesperat. Torna-ho a provar més tard.")
  })

  it('US-37, criterion 3, CCP-03 and CCP-04: the rule and the match show while typing, as at register (US-01)', () => {
    const viewModel = useChangePasswordViewModel(fakeDependencies())

    viewModel.newPassword.value = 'platja2026'
    expect(viewModel.newPasswordError.value).toBe('La contrasenya ha de tenir 8 caràcters, una majúscula i un número.')

    viewModel.newPassword.value = 'Platja2026'
    viewModel.repeatPassword.value = 'Platja2025'
    expect(viewModel.newPasswordError.value).toBeNull()
    expect(viewModel.repeatPasswordError.value).toBe('Les contrasenyes no coincideixen')
  })

  it('typing in a field clears its own error and the one under the button, not the others', async () => {
    const viewModel = filledViewModel(fakeDependencies({ changePassword: failingChange('SAME_PASSWORD') }))
    await viewModel.submit()
    expect(viewModel.newPasswordError.value).toBe("La contrasenya nova ha de ser diferent de l'actual.")

    viewModel.currentPassword.value = 'Evolt2027'
    expect(viewModel.newPasswordError.value).toBe("La contrasenya nova ha de ser diferent de l'actual.")

    viewModel.newPassword.value = 'Platja2027'
    expect(viewModel.newPasswordError.value).toBeNull()

    const failing = filledViewModel(fakeDependencies({ changePassword: failingChange('INTERNAL_ERROR') }))
    await failing.submit()
    expect(failing.submitError.value).not.toBeNull()
    failing.repeatPassword.value = 'Platja2026 '
    expect(failing.submitError.value).toBeNull()
  })

  it('does not send twice while it is sending', async () => {
    let finish: () => void = () => undefined
    const dependencies = fakeDependencies({
      changePassword: vi.fn(() => new Promise<{ status: 'ok' }>((resolve) => { finish = () => resolve({ status: 'ok' }) })),
    })
    const viewModel = filledViewModel(dependencies)

    const first = viewModel.submit()
    expect(viewModel.canSubmit.value).toBe(false)
    expect(await viewModel.submit()).toBe(false)
    finish()
    await first

    expect(dependencies.changePassword).toHaveBeenCalledTimes(1)
  })
})
