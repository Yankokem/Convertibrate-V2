import type { FallbackProfile, TargetExtension, YoutubeFormat } from '../shared/ipc'

export const LOCAL_EXTENSION: TargetExtension = '.mp4'

export const YOUTUBE_FORMAT_OPTIONS: Array<{ label: YoutubeFormat; extension: TargetExtension }> = [
  { label: 'MP3', extension: '.mp3' },
  { label: 'MP4', extension: '.mp4' },
]

export const PROFILE_OPTIONS: FallbackProfile[] = ['Archive', 'Web', 'Fast']
