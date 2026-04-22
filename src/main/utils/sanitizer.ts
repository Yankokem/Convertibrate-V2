const INVALID_FILENAME_CHARS = /[<>:"/\\|?*]/g
const SHELL_SPECIAL_CHARS = /[;|&$><`]/

export function sanitizeFilename(value: string, fallback = 'video'): string {
  const cleaned = value.trim().replace(INVALID_FILENAME_CHARS, '').replace(/[\s]+/g, ' ').trim()
  const normalized = cleaned.replace(/[. ]+$/g, '')
  return normalized || fallback
}

export function sanitizeYoutubeUrl(url: string): string {
  return url.trim()
}

export function hasShellSpecialCharacters(value: string): boolean {
  return SHELL_SPECIAL_CHARS.test(value)
}
