import { promises as fs } from 'node:fs'
import path from 'node:path'

export interface LyricsResult {
  syncedLyrics: string | null
  plainLyrics: string | null
  source: 'lrclib' | null
}

const USER_AGENT = 'Convertibrate/1.0.0 (https://github.com/Yankokem/Convertibrate)'

/**
 * Clean track title for better lyrics search matching (e.g. remove '- Live', '(Remastered)', etc.)
 */
function cleanTitleForSearch(title: string): string {
  return title
    .replace(/\s*-\s*Live.*$/i, '')
    .replace(/\s*\(Live.*?\)/gi, '')
    .replace(/\s*\(Remastered.*?\)/gi, '')
    .replace(/\s*-\s*Remastered.*$/i, '')
    .replace(/\s*\(feat\..*?\)/gi, '')
    .replace(/\s*\[.*?\]/g, '')
    .trim()
}

/**
 * Fetch synchronized time-coded lyrics and plain lyrics from LRCLIB
 */
export async function fetchLyrics(params: {
  artist: string
  title: string
  album?: string
  duration?: number
}): Promise<LyricsResult> {
  const cleanTitle = cleanTitleForSearch(params.title)
  const artist = params.artist.trim()

  // 1. Try Exact Lookup Endpoint
  try {
    const query = new URLSearchParams({
      artist_name: artist,
      track_name: cleanTitle,
    })
    if (params.album) query.set('album_name', params.album)
    if (params.duration && params.duration > 0) query.set('duration', Math.round(params.duration).toString())

    const res = await fetch(`https://lrclib.net/api/get?${query.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(4000),
    })

    if (res.ok) {
      const data = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string }
      if (data.syncedLyrics || data.plainLyrics) {
        return {
          syncedLyrics: data.syncedLyrics || null,
          plainLyrics: data.plainLyrics || null,
          source: 'lrclib',
        }
      }
    }
  } catch {
    // Exact match failed or timed out, try search fallback
  }

  // 2. Fallback to Search Endpoint
  try {
    const query = new URLSearchParams({
      q: `${artist} ${cleanTitle}`,
    })

    const res = await fetch(`https://lrclib.net/api/search?${query.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(4000),
    })

    if (res.ok) {
      const items = (await res.json()) as Array<{
        syncedLyrics?: string
        plainLyrics?: string
        duration?: number
      }>

      if (Array.isArray(items) && items.length > 0) {
        // Find best match (prefer items with synced lyrics and closest duration if duration provided)
        const withSynced = items.find((i) => Boolean(i.syncedLyrics)) || items[0]
        if (withSynced && (withSynced.syncedLyrics || withSynced.plainLyrics)) {
          return {
            syncedLyrics: withSynced.syncedLyrics || null,
            plainLyrics: withSynced.plainLyrics || null,
            source: 'lrclib',
          }
        }
      }
    }
  } catch {
    // Search fallback failed
  }

  return {
    syncedLyrics: null,
    plainLyrics: null,
    source: null,
  }
}

/**
 * Save companion .lrc file next to the audio file
 */
export async function saveLrcFile(audioOutputPath: string, syncedLyrics: string): Promise<string> {
  const dir = path.dirname(audioOutputPath)
  const baseName = path.basename(audioOutputPath, path.extname(audioOutputPath))
  const lrcPath = path.join(dir, `${baseName}.lrc`)

  await fs.writeFile(lrcPath, syncedLyrics.trim() + '\n', 'utf-8')
  return lrcPath
}
