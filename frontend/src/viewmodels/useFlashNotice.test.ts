// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FLASH_NOTICE_MS, takeNavigationNotice, useFlashNotice, type Later } from './useFlashNotice'

beforeEach(() => {
  window.history.replaceState(null, '')
})

describe('takeNavigationNotice', () => {
  it('reads the notice of the router state once and removes it, keeping the rest of the state', () => {
    window.history.replaceState({ position: 3, notice: 'Perfil actualitzat.' }, '')

    expect(takeNavigationNotice()).toBe('Perfil actualitzat.')
    expect(takeNavigationNotice()).toBeNull()
    expect(window.history.state).toEqual({ position: 3 })
  })

  it('is null when the state has no text notice', () => {
    expect(takeNavigationNotice()).toBeNull()
    window.history.replaceState({ notice: 5 }, '')
    expect(takeNavigationNotice()).toBeNull()
  })
})

describe('useFlashNotice', () => {
  it('US-36, criterion 3: shows the notice of the navigation for 2 s', () => {
    const later = vi.fn<Later>()
    const flash = useFlashNotice(later, () => 'Email actualitzat.')

    flash.showNavigationNotice()

    expect(flash.notice.value).toBe('Email actualitzat.')
    expect(later).toHaveBeenCalledWith(expect.any(Function), FLASH_NOTICE_MS)
    later.mock.calls[0][0]()
    expect(flash.notice.value).toBeNull()
  })

  it('shows nothing when the navigation brought no notice', () => {
    const flash = useFlashNotice(vi.fn(), () => null)

    flash.showNavigationNotice()

    expect(flash.notice.value).toBeNull()
  })

  it('a newer notice is not cleared by the timer of the older one', () => {
    const later = vi.fn<Later>()
    const flash = useFlashNotice(later, () => null)

    flash.show('Un')
    flash.show('Dos')
    later.mock.calls[0][0]()

    expect(flash.notice.value).toBe('Dos')
  })
})
