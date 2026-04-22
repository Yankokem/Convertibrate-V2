const YOUTUBE_URL_PATTERN = /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[\w-]+/i

export function validateYoutubeUrl(url: string): string | null {
  const value = url.trim()
  if (!value) {
    return 'Paste a YouTube URL first.'
  }
  if (!YOUTUBE_URL_PATTERN.test(value)) {
    return 'Only YouTube URLs are supported.'
  }
  if (/[;|&$><`]/.test(value)) {
    return 'URL contains unsafe characters.'
  }
  return null
}
