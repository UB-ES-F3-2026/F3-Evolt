/**
 * The profile of the person in the session (docs/api.md §22.1).
 *
 * Contract invariants worth remembering:
 * - `name` is null when the person never gave one; the avatar then uses the @username.
 * - `username` comes without the `@` and cannot be edited.
 * - `identifier` is the normalized email or phone they log in with.
 */

import { initials } from './user'

export type IdentifierType = 'email' | 'phone'

export interface Profile {
  id: string
  name: string | null
  username: string
  identifier: string
  identifierType: IdentifierType
}

export type ProfileJson = Profile

/** POST /api/profile/identifier/code (docs/api.md §22.3): the new identifier, normalized. */
export interface IdentifierCodeJson {
  identifier: string
}

/** Longest visible name; the field stops there and says nothing (docs/api.md §22.2). */
export const MAX_NAME_LENGTH = 40

export function fromApiProfile(json: ProfileJson): Profile {
  return {
    id: json.id,
    name: json.name ?? null,
    username: json.username,
    identifier: json.identifier,
    identifierType: json.identifierType,
  }
}

/** The letters of the round avatar: the visible name's, or the @username's without one («UD», «HF»). */
export function profileInitials(profile: Profile): string {
  return initials(profile)
}

/** What «Verifica'l» says once the new identifier is saved (US-36, criterion 6). */
export function identifierUpdatedMessage(type: IdentifierType): string {
  return type === 'email' ? 'Email actualitzat.' : 'Telèfon actualitzat.'
}
