// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closeSession,
  endSession,
  getToken,
  hasSession,
  onSessionClosed,
  onSessionEnded,
  saveToken,
  touchSession,
} from './session'

const FIVE_MINUTES_MS = 5 * 60 * 1000
const ended = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  ended.mockReset()
  onSessionEnded(ended)
})

afterEach(() => {
  closeSession()
  vi.useRealTimers()
})

describe('session token', () => {
  it('has no session at the start', () => {
    expect(getToken()).toBeNull()
    expect(hasSession()).toBe(false)
  })

  it('keeps the token until the session is closed', () => {
    saveToken('token-1')
    expect(getToken()).toBe('token-1')
    expect(hasSession()).toBe(true)

    closeSession()
    expect(getToken()).toBeNull()
    expect(hasSession()).toBe(false)
  })
})

describe('endSession', () => {
  it('US-37, criterion 5: closes the session and tells the router why it ended', () => {
    saveToken('token-1')

    endSession('too-many-password-attempts')

    expect(hasSession()).toBe(false)
    expect(ended).toHaveBeenCalledWith('too-many-password-attempts')
  })
})

describe('inactivity', () => {
  it('ends the session after 5 minutes without activity', () => {
    saveToken('token-1')

    vi.advanceTimersByTime(FIVE_MINUTES_MS - 1000)
    expect(ended).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(ended).toHaveBeenCalledWith('inactivity')
    expect(hasSession()).toBe(false)
  })

  it('starts counting again with each activity', () => {
    saveToken('token-1')

    vi.advanceTimersByTime(FIVE_MINUTES_MS - 1000)
    touchSession()
    vi.advanceTimersByTime(FIVE_MINUTES_MS - 1000)

    expect(ended).not.toHaveBeenCalled()
    expect(hasSession()).toBe(true)
  })

  it('does not end anything without a session', () => {
    touchSession()

    vi.advanceTimersByTime(FIVE_MINUTES_MS)

    expect(ended).not.toHaveBeenCalled()
  })

  it('does not fire after the person has logged out', () => {
    saveToken('token-1')
    closeSession()

    vi.advanceTimersByTime(FIVE_MINUTES_MS)

    expect(ended).not.toHaveBeenCalled()
  })
})

describe('endSession', () => {
  it('clears the token and tells why', () => {
    saveToken('token-1')

    endSession('unauthenticated')

    expect(hasSession()).toBe(false)
    expect(ended).toHaveBeenCalledWith('unauthenticated')
  })
})

describe('onSessionClosed', () => {
  it('runs every listener registered for the close', () => {
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = onSessionClosed(first)
    const stopSecond = onSessionClosed(second)

    closeSession()

    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()

    stopFirst()
    stopSecond()
  })

  it('a listener that throws does not stop the others nor the redirect of endSession', () => {
    const broken = vi.fn(() => {
      throw new Error('a listener blew up')
    })
    const healthy = vi.fn()
    const stopBroken = onSessionClosed(broken)
    const stopHealthy = onSessionClosed(healthy)
    saveToken('token-1')

    endSession('unauthenticated')

    expect(broken).toHaveBeenCalledOnce()
    expect(healthy).toHaveBeenCalledOnce()
    expect(ended).toHaveBeenCalledWith('unauthenticated')

    stopBroken()
    stopHealthy()
  })

  it('the unsubscribe removes that listener and only that one', () => {
    const leaving = vi.fn()
    const staying = vi.fn()
    const stopLeaving = onSessionClosed(leaving)
    const stopStaying = onSessionClosed(staying)

    closeSession()
    stopLeaving()
    closeSession()

    expect(leaving).toHaveBeenCalledOnce()
    expect(staying).toHaveBeenCalledTimes(2)

    stopStaying()
  })
})
