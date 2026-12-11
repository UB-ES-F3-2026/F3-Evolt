/** /api/pots — the user's pots (US-17, US-18, US-19, US-21). One function per endpoint. */

import { apiGet, apiPost } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import {
  mockContribute,
  mockCreatePot,
  mockDeleteAutoContribution,
  mockEditAutoContribution,
  mockGetAutoContribution,
  mockPauseAutoContribution,
  mockPotMovements,
  mockPots,
  mockResumeAutoContribution,
  mockScheduleAutoContribution,
  mockWithdraw,
} from '@/mocks/pots'
import {
  fromApiAutoContribution,
  fromApiContribution,
  fromApiPotCreated,
  fromApiPotMovements,
  fromApiPots,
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
  type PotMovement,
  type PotMovementsJson,
  type PotsJson,
  type ScheduleAutoContributionRequest,
  type Withdrawal,
  type WithdrawalJson,
} from '@/models/pot'

export async function getPots(): Promise<Pot[]> {
  const json = useMocks() ? mockPots() : await apiGet<PotsJson>('/api/pots')
  return fromApiPots(json.items)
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
