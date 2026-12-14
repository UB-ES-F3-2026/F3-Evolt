import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { isApiError } from '@/models/apiError'
import { AMOUNT_FORMAT_MESSAGE, messageForCode, toUserMessage } from '@/models/errorMessages'
import { eurosToCents } from '@/models/money'
import {
  DEFAULT_POT_COLOR,
  MAX_POT_MEMBERS,
  POT_COLOR_LABELS,
  POT_COLORS,
  type CreatePotRequest,
  type PotColor,
  type PotCreated,
} from '@/models/pot'
import type { UserSummary } from '@/models/user'
import type { XpChanges } from '@/models/xp'
import { createPot } from '@/services/pots/potsService'
import { sessionGeneration } from '@/services/session'
import { searchUsers } from '@/services/usersService'
import { showXpAnswer } from '@/viewmodels/useXpOutcome'

// Waits this long after the last key before asking, so typing a phone is one request, not nine.
const TYPING_PAUSE_MS = 250

// P179 (docs/api.md §23.3): a shared pot without invitees cannot be created.
const INVITE_REQUIRED_MESSAGE = 'Convida almenys una persona.'

export interface CreatePotDependencies {
  createPot: (request: CreatePotRequest) => Promise<PotCreated>
  goToPots: () => Promise<unknown>
  searchUsers: (q: string) => Promise<UserSummary[]>
  wait: (ms: number) => Promise<void>
  showXpAnswer: (answer: XpChanges, generation: number) => void
}

/**
 * «Crear guardiola» form (US-17): name, optional target and colour, their checks, and creating it.
 * Since US-32 the pot can also be shared: then it asks for 1 to 4 people to invite.
 */
export function useCreatePotViewModel(dependencies: CreatePotDependencies = defaultDependencies()) {
  const name = ref('')
  const target = ref('')
  const color = ref<PotColor>(DEFAULT_POT_COLOR)
  const isSubmitting = ref(false)
  const submitError = ref<string | null>(null)
  // The backend's answer about one field, shown under that field until it changes.
  const serverNameError = ref<string | null>(null)
  const serverTargetError = ref<string | null>(null)
  const serverInviteError = ref<string | null>(null)
  // An empty name only turns red once the person has written in it or left it: nobody has made a mistake yet.
  const isNameTouched = ref(false)

  const isShared = ref(false)
  const invitees = ref<UserSummary[]>([])

  // «Convidar» search: what is typed, the people it finds, and whether an answer is on its way.
  const query = ref('')
  const results = ref<UserSummary[]>([])
  const isSearching = ref(false)
  const hasLoaded = ref(false)
  const searchError = ref<string | null>(null)

  const targetCents = computed(() => eurosToCents(target.value))

  // Same rules as the backend (docs/api.md §9.3), checked here only to answer before sending.
  const nameError = computed(() => {
    if (serverNameError.value !== null) return serverNameError.value
    return isNameTouched.value && name.value.trim() === '' ? messageForCode('INVALID_POT_NAME') : null
  })

  const targetError = computed(() => {
    if (serverTargetError.value !== null) return serverTargetError.value
    const typed = target.value.trim()
    if (typed === '') return null // the target is optional
    // eurosToCents only reads digits, so a minus sign would read as a format error: US-17 asks for this text.
    if (typed.startsWith('-')) return messageForCode('INVALID_TARGET')
    if (targetCents.value === null) return AMOUNT_FORMAT_MESSAGE
    if (targetCents.value <= 0) return messageForCode('INVALID_TARGET')
    return null
  })

  // Five members counting the person who creates the pot, so at most four invitees (§23.3).
  const isMembersFull = computed(() => invitees.value.length >= MAX_POT_MEMBERS - 1)

  /**
   * What to show under the invite area. The backend's answer wins; otherwise a shared pot
   * with nobody invited explains why «Crear» is off (P179: «Convida almenys una persona.»).
   */
  const inviteError = computed(() => {
    if (serverInviteError.value !== null) return serverInviteError.value
    return isShared.value && invitees.value.length === 0 ? INVITE_REQUIRED_MESSAGE : null
  })

  const canSubmit = computed(
    () =>
      name.value.trim() !== '' &&
      targetError.value === null &&
      !isSubmitting.value &&
      (!isShared.value || invitees.value.length > 0),
  )

  const colorOptions = POT_COLORS.map((value) => ({ value, label: POT_COLOR_LABELS[value] }))

  // New data makes the previous answer from the backend stale.
  watch(name, () => {
    isNameTouched.value = true
    serverNameError.value = null
    submitError.value = null
  })
  watch(target, () => {
    serverTargetError.value = null
    submitError.value = null
  })
  watch(invitees, () => {
    serverInviteError.value = null
  })

  // Each request gets a number; an answer that is not the latest one is dropped.
  let latestRequest = 0
  let latestPause = 0

  /** Asks for the people matching the bar; only a shared pot invites anyone. */
  async function search(): Promise<void> {
    const request = ++latestRequest
    isSearching.value = true
    searchError.value = null
    try {
      const found = await dependencies.searchUsers(query.value)
      if (request !== latestRequest) return
      results.value = found
    } catch (failure) {
      if (request !== latestRequest) return
      results.value = []
      searchError.value = toUserMessage(failure)
    }
    isSearching.value = false
    hasLoaded.value = true
  }

  watch(query, async () => {
    const pause = ++latestPause
    // An empty bar finds nobody here: the full list of users is not what this field is for.
    if (!isShared.value || query.value.trim() === '') {
      latestRequest += 1 // an answer on its way is no longer wanted
      results.value = []
      searchError.value = null
      isSearching.value = false
      hasLoaded.value = false
      return
    }
    await dependencies.wait(TYPING_PAUSE_MS)
    if (pause === latestPause) await search()
  })

  // A normal pot cannot carry invitees (§23.3): turning the switch off drops them, or the body would be refused.
  watch(isShared, (shared) => {
    serverInviteError.value = null
    if (shared) return
    invitees.value = []
    latestPause += 1
    latestRequest += 1
    query.value = ''
    results.value = []
    searchError.value = null
    isSearching.value = false
    hasLoaded.value = false
  })

  /** Leaving the name empty is a mistake too (US-17, criterion 4), not only clearing it. */
  function touchName(): void {
    isNameTouched.value = true
  }

  function isPicked(userId: string): boolean {
    return invitees.value.some((invitee) => invitee.id === userId)
  }

  /** Chooses someone from the results; the same person twice, or a fifth, does nothing. */
  function pick(user: UserSummary): void {
    if (isPicked(user.id) || isMembersFull.value) return
    invitees.value = [...invitees.value, user]
  }

  function removeInvitee(userId: string): void {
    invitees.value = invitees.value.filter((invitee) => invitee.id !== userId)
  }

  async function submit(): Promise<boolean> {
    isNameTouched.value = true
    if (!canSubmit.value) return false
    isSubmitting.value = true
    submitError.value = null

    const request: CreatePotRequest = {
      name: name.value,
      target: target.value.trim() === '' ? null : targetCents.value,
      color: color.value,
    }
    // A normal pot sends the same three fields as before: no `shared`, no `inviteeIds` (§23.3).
    if (isShared.value) {
      request.shared = true
      request.inviteeIds = invitees.value.map((invitee) => invitee.id)
    }

    // Remembered before the request: if the session closes while it is in flight,
    // the XP that comes back belongs to the previous account (see useXpOutcome).
    const generation = sessionGeneration()

    try {
      const created = await dependencies.createPot(request)
      await dependencies.goToPots()
      // After navigating, so the notice appears over the list (US-23, criterion 3);
      // the order of notices vs celebration is owned by useXpOutcome (US-24, criterion 4).
      dependencies.showXpAnswer(created.xp, generation)
      return true
    } catch (failure) {
      if (isApiError(failure) && failure.code === 'INVALID_POT_NAME') {
        serverNameError.value = messageForCode('INVALID_POT_NAME')
      } else if (isApiError(failure) && failure.code === 'INVALID_TARGET') {
        serverTargetError.value = messageForCode('INVALID_TARGET')
      } else if (isApiError(failure) && failure.code === 'TOO_MANY_MEMBERS') {
        // The invite area is where this person can fix it, so the text goes there.
        serverInviteError.value = messageForCode('TOO_MANY_MEMBERS')
      } else if (isApiError(failure) && failure.code === 'INVALID_INVITEES') {
        // §23.10: this screen shows the generic text for a badly formed or missing invitee.
        serverInviteError.value = messageForCode('VALIDATION_ERROR')
      } else {
        // The form keeps what was typed, so the person only has to try again.
        submitError.value = toUserMessage(failure)
      }
      return false
    } finally {
      isSubmitting.value = false
    }
  }

  return {
    name,
    target,
    color,
    colorOptions,
    nameError,
    targetError,
    submitError,
    canSubmit,
    isSubmitting,
    touchName,
    submit,
    isShared,
    invitees,
    isMembersFull,
    inviteError,
    query,
    results,
    isSearching,
    hasLoaded,
    searchError,
    isPicked,
    pick,
    removeInvitee,
  }
}

function defaultDependencies(): CreatePotDependencies {
  const router = useRouter()
  return {
    createPot,
    // Replace: going back from the list must not reopen a form that was already sent.
    goToPots: () => router.replace({ name: 'pots' }),
    searchUsers,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    showXpAnswer,
  }
}
