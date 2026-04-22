import { CONFLICT_POLICIES, FALLBACK_PROFILES, THEME_MODES, YOUTUBE_FORMATS, type AppSettings } from '../shared/ipc'

export function validateSettings(input: AppSettings): string[] {
  const errors: string[] = []

  if (!YOUTUBE_FORMATS.includes(input.youtube_format)) {
    errors.push('Invalid YouTube format.')
  }
  if (!CONFLICT_POLICIES.includes(input.conflict_policy)) {
    errors.push('Invalid conflict policy.')
  }
  if (!FALLBACK_PROFILES.includes(input.profile)) {
    errors.push('Invalid fallback profile.')
  }
  if (!THEME_MODES.includes(input.theme_mode)) {
    errors.push('Invalid theme mode.')
  }

  return errors
}
