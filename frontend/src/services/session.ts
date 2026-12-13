/**
 * Where the session token lives, and how a session ends (docs/api.md §8.2).
 * sessionStorage: it survives a reload, and closing the tab leaves no session behind,
 * which suits a bank app better than localStorage.
 */

const TOKEN_KEY = 'evolt.session.token'
const INACTIVITY_MS = 5 * 60 * 1000

export type SessionEndReason = 'inactivity' | 'unauthenticated' | 'too-many-password-attempts'

let inactivityTimer: ReturnType<typeof setTimeout> | null = null
let sessionEndedListener: ((reason: SessionEndReason) => void) | null = null
/**
 * How many sessions have closed here. An answer belongs to the session that asked
 * for it: once the generation moves on (logout, 401, inactivity), an answer still
 * travelling from the backend belongs to the previous account, and publishing it
 * would re-queue their XP and celebration over the login screen — the race between
 * an in-flight answer and the close.
 */
let generation = 0
/**
 * Two notification channels: "closed" fires whenever the person left (logout, 401,
 * inactivity) so viewmodels can wipe their module-level state before the next account
 * sees it — nobody needs redirecting there. "ended" stays a single slot for the router
 * (last registration wins, it must send the person to login). Viewmodels register their
 * own listeners at module scope (viewmodel→service); the service never imports a viewmodel.
 */
const sessionClosedListeners: Array<() => void> = []

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY)
}

export function saveToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token)
  touchSession()
}

export function hasSession(): boolean {
  return getToken() !== null
}

/**
 * The backend only answers SESSION_EXPIRED when a request arrives, so with nobody
 * touching the app it would never say anything. US-03 wants the app back at the login
 * after 5 minutes doing nothing, so this timer mirrors the backend's. The backend still decides.
 */
export function touchSession(): void {
  stopInactivityTimer()
  if (!hasSession()) return
  inactivityTimer = setTimeout(() => endSession('inactivity'), INACTIVITY_MS)
}

/**
 * The generation an action must remember *before* its first await: an answer that
 * comes back after a close belongs to another session and has to be dropped.
 */
export function sessionGeneration(): number {
  return generation
}

/**
 * The person left: viewmodels hear about it to clear their state; no redirect needed.
 * Every listener runs, even a broken one: a notification must never be able to skip
 * the clearing of the others or the redirect of `endSession`.
 */
export function closeSession(): void {
  stopInactivityTimer()
  sessionStorage.removeItem(TOKEN_KEY)
  generation += 1
  for (const listener of sessionClosedListeners) {
    try {
      listener()
    } catch {
      // Ignored on purpose: there is nobody here who could fix that listener.
    }
  }
}

/** The session was lost without asking for it. */
export function endSession(reason: SessionEndReason): void {
  try {
    closeSession()
  } finally {
    // The redirect to the login happens whatever the closed listeners did above.
    sessionEndedListener?.(reason)
  }
}

/** The router listens here, so that this layer does not need to know about screens. */
export function onSessionEnded(listener: (reason: SessionEndReason) => void): void {
  sessionEndedListener = listener
}

/**
 * Viewmodels register at module scope to wipe their state on closeSession (see above).
 * The returned function removes that one registration, so a test — or a module that
 * goes away under HMR — can leave without the list growing forever.
 */
export function onSessionClosed(listener: () => void): () => void {
  sessionClosedListeners.push(listener)
  return () => {
    const index = sessionClosedListeners.indexOf(listener)
    if (index !== -1) sessionClosedListeners.splice(index, 1)
  }
}

function stopInactivityTimer(): void {
  if (inactivityTimer !== null) clearTimeout(inactivityTimer)
  inactivityTimer = null
}
