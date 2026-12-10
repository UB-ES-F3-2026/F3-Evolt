import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { messageForCode, toUserMessage } from '@/models/errorMessages'
import { profileInitials, type Profile } from '@/models/profile'
import { getProfile, saveName } from '@/services/profile/profileService'
import { useFlashNotice, type Later } from '@/viewmodels/useFlashNotice'

export const PROFILE_UPDATED = 'Perfil actualitzat.'

export interface EditProfileDependencies {
  getProfile: () => Promise<Profile>
  saveName: (name: string) => Promise<Profile>
  /** Back to «Perfil», which shows the notice at the bottom. */
  goToProfile: (notice: string) => Promise<unknown>
  /** Overrides the 2 s timer, so the tests do not wait. */
  later?: Later
}

/**
 * «Editar el perfil» screen (US-36, criteria 1 to 3): the avatar, the visible name, the @username
 * that cannot be edited and the email or phone with its «Canviar». «Desar» only works with a new name.
 */
export function useEditProfileViewModel(dependencies: EditProfileDependencies = defaultDependencies()) {
  const profile = ref<Profile | null>(null)
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)
  const name = ref('')
  const isSaving = ref(false)
  const saveError = ref<string | null>(null)
  /** «Email actualitzat.» or «Telèfon actualitzat.», brought by «Verifica'l», for 2 s. */
  const { notice, showNavigationNotice } = useFlashNotice(dependencies.later)

  const trimmedName = computed(() => name.value.trim())
  const savedName = computed(() => profile.value?.name ?? '')
  /** The letters come from the saved profile: the name being typed is not saved yet. */
  const avatar = computed(() => (profile.value === null ? '' : profileInitials(profile.value)))
  // No message before the person touches the field: a profile without a name starts empty.
  const nameError = computed(() =>
    profile.value !== null && trimmedName.value === '' && name.value !== savedName.value
      ? messageForCode('INVALID_NAME')
      : null,
  )
  const canSave = computed(
    () =>
      profile.value !== null &&
      trimmedName.value !== '' &&
      trimmedName.value !== savedName.value &&
      !isSaving.value,
  )

  watch(name, () => {
    saveError.value = null
  })

  /** Opens the screen: shows the notice «Verifica'l» left, if any, and loads the profile. */
  async function start(): Promise<void> {
    showNavigationNotice()
    await load()
  }

  async function load(): Promise<void> {
    isLoading.value = true
    loadError.value = null
    try {
      profile.value = await dependencies.getProfile()
      name.value = profile.value.name ?? ''
    } catch (failure) {
      loadError.value = toUserMessage(failure)
    } finally {
      isLoading.value = false
    }
  }

  async function save(): Promise<void> {
    if (!canSave.value) return
    isSaving.value = true
    saveError.value = null
    try {
      profile.value = await dependencies.saveName(trimmedName.value)
      await dependencies.goToProfile(PROFILE_UPDATED)
    } catch (failure) {
      saveError.value = toUserMessage(failure)
    } finally {
      isSaving.value = false
    }
  }

  return { profile, avatar, name, nameError, canSave, isLoading, loadError, isSaving, saveError, notice, start, load, save }
}

function defaultDependencies(): EditProfileDependencies {
  const router = useRouter()
  return {
    getProfile,
    saveName,
    goToProfile: (notice) => router.push({ name: 'profile', state: { notice } }),
  }
}
