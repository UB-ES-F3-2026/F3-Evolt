/** /api/profile/password — change the password with the current one (US-37, docs/api.md §22.5). */

import { apiPost } from '@/services/apiClient'
import { useMocks } from '@/mocks'
import { mockChangePassword } from '@/mocks/auth'
import type { ChangePasswordRequest, StatusJson } from '@/models/auth'

export async function changePassword(request: ChangePasswordRequest): Promise<StatusJson> {
  return useMocks() ? mockChangePassword(request) : apiPost<StatusJson>('/api/profile/password', request)
}
