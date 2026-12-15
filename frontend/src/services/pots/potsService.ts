/** /api/pots — the user's pots (US-17, US-18, US-19, US-21, US-32). One function per endpoint. */

import { apiGet, apiPost } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import {
  mockAcceptInvitation,
  mockContribute,
  mockCreatePot,
  mockDeleteAutoContribution,
  mockEditAutoContribution,
  mockGetAutoContribution,
  mockLeavePot,
  mockPauseAutoContribution,
  mockPotMovements,
  mockPots,
  mockRejectInvitation,
  mockResumeAutoContribution,
  mockScheduleAutoContribution,
  mockWithdraw,
} from '@/mocks/pots'
import {
  fromApiAutoContribution,
  fromApiContribution,
  fromApiLeave,
  fromApiPot,
  fromApiPotCreated,
  fromApiPotMovements,
  fromApiPotsPage,
  fromApiWithdrawal,
  type AutoContribution,
  type AutoContributionEnvelopeJson,
  type AutoContributionJson,
  type Contribution,
  type ContributionJson,
  type CreatePotRequest,
  type Pot,
  type PotCreated,
  type PotCreatedJson,
  type PotJson,
  type PotLeave,
  type PotLeaveJson,
  type PotMovement,
  type PotMovementsJson,
  type PotsJson,
  type PotsPage,
  type ScheduleAutoContributionRequest,
  type Withdrawal,
  type WithdrawalJson,
} from '@/models/pot'

/** GET /api/pots (docs/api.md §9.2, §23.4): the pots and the invitations still to answer. */
export async function getPots(): Promise<PotsPage> {
  const json = useMocks() ? mockPots() : await apiGet<PotsJson>('/api/pots')
  return fromApiPotsPage(json)
}

export async function createPot(request: CreatePotRequest): Promise<PotCreated> {
  const json = useMocks() ? mockCreatePot(request) : await apiPost<PotCreatedJson>('/api/pots', request)
  return fromApiPotCreated(json)
}

export async function getPotMovements(potId: string): Promise<PotMovement[]> {
  const json = useMocks()
    ? mockPotMovements(potId)
    : await apiGet<PotMovementsJson>(`/api/pots/${encodeURIComponent(potId)}/movements`)
  return fromApiPotMovements(json.items)
}

export async function contribute(potId: string, amountCents: number): Promise<Contribution> {
  const json = useMocks()
    ? mockContribute(potId, { amount: amountCents })
    : await apiPost<ContributionJson>(`/api/pots/${encodeURIComponent(potId)}/contributions`, {
        amount: amountCents,
      })
  return fromApiContribution(json)
}

export async function withdraw(potId: string, amountCents: number): Promise<Withdrawal> {
  const json = useMocks()
    ? mockWithdraw(potId, { amount: amountCents })
    : await apiPost<WithdrawalJson>(`/api/pots/${encodeURIComponent(potId)}/withdrawals`, {
        amount: amountCents,
      })
  return fromApiWithdrawal(json)
}

/** GET /api/pots/{potId}/auto-contribution (docs/api.md §19.2, US-21): null when none is scheduled. */
export async function getAutoContribution(potId: string): Promise<AutoContribution | null> {
  const json = useMocks()
    ? mockGetAutoContribution(potId)
    : await apiGet<AutoContributionEnvelopeJson>(`/api/pots/${encodeURIComponent(potId)}/auto-contribution`)
  return json.autoContribution === null ? null : fromApiAutoContribution(json.autoContribution)
}

/** POST /api/pots/{potId}/auto-contribution (docs/api.md §19.3, US-21): schedules the plan, moves no money. */
export async function scheduleAutoContribution(
  potId: string,
  request: ScheduleAutoContributionRequest,
): Promise<AutoContribution> {
  const json = useMocks()
    ? mockScheduleAutoContribution(potId, request)
    : await apiPost<AutoContributionJson>(`/api/pots/${encodeURIComponent(potId)}/auto-contribution`, request)
  return fromApiAutoContribution(json)
}

/** POST /api/pots/{potId}/auto-contribution/pause (docs/api.md §19.4, US-41): the plan stays, it stops firing. */
export async function pauseAutoContribution(potId: string): Promise<AutoContribution> {
  const json = useMocks()
    ? mockPauseAutoContribution(potId)
    : await apiPost<AutoContributionJson>(`/api/pots/${encodeURIComponent(potId)}/auto-contribution/pause`, undefined)
  return fromApiAutoContribution(json)
}

/** POST /api/pots/{potId}/auto-contribution/resume (docs/api.md §19.4, US-41): the paused plan fires again. */
export async function resumeAutoContribution(potId: string): Promise<AutoContribution> {
  const json = useMocks()
    ? mockResumeAutoContribution(potId)
    : await apiPost<AutoContributionJson>(`/api/pots/${encodeURIComponent(potId)}/auto-contribution/resume`, undefined)
  return fromApiAutoContribution(json)
}

/** POST /api/pots/{potId}/auto-contribution/edit (docs/api.md §19.5, US-41): same body shape as schedule (§19.3). */
export async function editAutoContribution(
  potId: string,
  request: ScheduleAutoContributionRequest,
): Promise<AutoContribution> {
  const json = useMocks()
    ? mockEditAutoContribution(potId, request)
    : await apiPost<AutoContributionJson>(`/api/pots/${encodeURIComponent(potId)}/auto-contribution/edit`, request)
  return fromApiAutoContribution(json)
}

/** POST /api/pots/{potId}/auto-contribution/delete (docs/api.md §19.5, US-41): removes the plan, moves no money. */
export async function deleteAutoContribution(potId: string): Promise<void> {
  if (useMocks()) mockDeleteAutoContribution(potId)
  // The delete has no body (docs/api.md §19.5) and answers { status: 'ok' }, which the screen ignores.
  else await apiPost<{ status: string }>(`/api/pots/${encodeURIComponent(potId)}/auto-contribution/delete`, undefined)
}

/**
 * POST /api/pots/{potId}/accept (docs/api.md §23.5): the pot as its new member sees it,
 * so it can go straight to the list. No body.
 */
export async function acceptInvitation(potId: string): Promise<Pot> {
  const json = useMocks()
    ? mockAcceptInvitation(potId)
    : await apiPost<AcceptAnswerJson>(`/api/pots/${encodeURIComponent(potId)}/accept`, undefined)
  return fromApiPot(potOfAcceptAnswer(json))
}

/**
 * POST /api/pots/{potId}/reject (docs/api.md §23.5): the invitation is gone, nothing to
 * map. No body.
 */
export async function rejectInvitation(potId: string): Promise<void> {
  if (useMocks()) {
    mockRejectInvitation(potId)
    return
  }
  await apiPost<{ status: string }>(`/api/pots/${encodeURIComponent(potId)}/reject`, undefined)
}

/**
 * POST /api/pots/{potId}/leave (docs/api.md §23.7): the money contributed goes back to the
 * main account, so the answer carries the new balance and, unless there was nothing, the
 * movement. No body.
 */
export async function leavePot(potId: string): Promise<PotLeave> {
  const json = useMocks()
    ? mockLeavePot(potId)
    : await apiPost<PotLeaveJson>(`/api/pots/${encodeURIComponent(potId)}/leave`, undefined)
  return fromApiLeave(json)
}

/** The accept answer is `{ pot }` (§23.5); a bare pot is tolerated until US-23 wraps it. */
type AcceptAnswerJson = { pot: PotJson } | PotJson

function potOfAcceptAnswer(json: AcceptAnswerJson): PotJson {
  return 'pot' in json ? json.pot : json
}
