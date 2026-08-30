import {
  APP_MODES,
  CONFLICT_POLICIES,
  DEFAULT_SETTINGS,
  FALLBACK_PROFILES,
  THEME_MODES,
  YOUTUBE_FORMATS,
  type AppSettings,
} from '../../shared/ipc'
import { hasShellSpecialCharacters } from '../utils/sanitizer'

const YOUTUBE_URL_PATTERN = /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[\w-]+/i

export const ACCEPTED_INPUT_EXTENSIONS = new Set(['.avi', '.mov', '.mkv', '.mp4'])

export function isYoutubeUrl(value: string): boolean {
  return YOUTUBE_URL_PATTERN.test(value.trim())
}

export function assertSafeYoutubeUrl(value: string): void {
  const trimmed = value.trim()
  if (!trimmed) {
    throw new Error('URL is required.')
  }
  if (!isYoutubeUrl(trimmed)) {
    throw new Error('Only valid YouTube URLs are supported.')
  }
  if (hasShellSpecialCharacters(trimmed)) {
    throw new Error('URL contains unsafe characters.')
  }
}

export function normalizeSettings(input: Partial<AppSettings>): AppSettings {
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...input,
  }

  if (!YOUTUBE_FORMATS.includes(merged.youtube_format)) {
    merged.youtube_format = DEFAULT_SETTINGS.youtube_format
  }

  if (!CONFLICT_POLICIES.includes(merged.conflict_policy)) {
    merged.conflict_policy = DEFAULT_SETTINGS.conflict_policy
  }

  if (!FALLBACK_PROFILES.includes(merged.profile)) {
    merged.profile = DEFAULT_SETTINGS.profile
  }

  if (!THEME_MODES.includes(merged.theme_mode)) {
    merged.theme_mode = DEFAULT_SETTINGS.theme_mode
  }

  if (!APP_MODES.includes(merged.last_mode)) {
    merged.last_mode = DEFAULT_SETTINGS.last_mode
  }

  merged.ffmpeg_path = (merged.ffmpeg_path ?? '').trim()
  merged.ffprobe_path = (merged.ffprobe_path ?? '').trim()
  merged.output_dir = (merged.output_dir ?? '').trim()
  merged.youtube_output_dir = (merged.youtube_output_dir ?? '').trim()
  merged.spotify_client_id = (merged.spotify_client_id ?? '').trim()
  merged.spotify_client_secret = (merged.spotify_client_secret ?? '').trim()
  merged.download_lrc_files = typeof merged.download_lrc_files === 'boolean' ? merged.download_lrc_files : DEFAULT_SETTINGS.download_lrc_files
  merged.embed_lyrics = typeof merged.embed_lyrics === 'boolean' ? merged.embed_lyrics : DEFAULT_SETTINGS.embed_lyrics

  return merged
}
