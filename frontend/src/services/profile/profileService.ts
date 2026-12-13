/** /api/profile — the profile of the person in the session (docs/api.md §22). One function per endpoint. */

import { apiGet, apiPost } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import {
  mockChangeIdentifier,
  mockProfile,
  mockRequestIdentifierCode,
  mockSaveName,
} from '@/mocks/profile'
import { fromApiProfile, type IdentifierCodeJson, type Profile, type ProfileJson } from '@/models/profile'

export async function getProfile(): Promise<Profile> {
  const json = useMocks() ? mockProfile() : await apiGet<ProfileJson>('/api/profile')
  return fromApiProfile(json)
}

export async function saveName(name: string): Promise<Profile> {
  const json = useMocks() ? mockSaveName(name) : await apiPost<ProfileJson>('/api/profile', { name })
  return fromApiProfile(json)
}

/** Asks for the code of a new email or phone; the answer carries it normalized. Also «Envia'm un codi nou». */
export async function requestIdentifierCode(identifier: string): Promise<string> {
  const json = useMocks()
    ? mockRequestIdentifierCode(identifier)
    : await apiPost<IdentifierCodeJson>('/api/profile/identifier/code', { identifier })
  return json.identifier
}

export async function changeIdentifier(identifier: string, code: string): Promise<Profile> {
  const json = useMocks()
    ? mockChangeIdentifier(identifier, code)
    : await apiPost<ProfileJson>('/api/profile/identifier', { identifier, code })
  return fromApiProfile(json)
}
