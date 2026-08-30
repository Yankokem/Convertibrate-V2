import { spawn } from 'node:child_process'
import { existsSync, renameSync, promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  type HistoryJob,
  type JobStatus,
  type RunSummary,
  type SpotifyExtractedJob,
  type SpotifyRunJobInput,
} from '../../shared/ipc'
import { sanitizeFilename } from '../utils/sanitizer'
import { runYoutubeJob } from './ytdlp.service'
import { getSettings } from './settings.service'
import { fetchLyrics, saveLrcFile } from './lyrics.service'

const require = createRequire(import.meta.url)
const spotifyUrlInfo = require('spotify-url-info')
const { getTracks: getSpotifyInfoTracks, getPreview: getSpotifyInfoPreview, getData: getSpotifyInfoData } = spotifyUrlInfo(fetch)

export interface SpotifyConversionContext {
  runId: string
  jobs: SpotifyRunJobInput[]
  outputDir: string
  ytDlpPath: string
  ffmpegPath: string
  resolvedOutputs: Map<string, string>
  signal: AbortSignal
  onStatus: (payload: {
    jobId: string
    status: JobStatus
    progress: number
    detail: string
    etaSeconds: number
    outputPath?: string
  }) => void
  onLog: (message: string) => void
}

export interface SpotifyConversionResult {
  summary: RunSummary
  historyJobs: HistoryJob[]
}

function parseSpotifyUrl(url: string): { type: 'track' | 'playlist' | 'album'; id: string } | null {
  const clean = url.trim()
  const uriMatch = clean.match(/^spotify:(track|playlist|album):([a-zA-Z0-9]{22})/)
  if (uriMatch) {
    return { type: uriMatch[1] as 'track' | 'playlist' | 'album', id: uriMatch[2] }
  }

  const urlMatch = clean.match(/open\.spotify\.com\/(track|playlist|album)\/([a-zA-Z0-9]{22})/)
  if (urlMatch) {
    return { type: urlMatch[1] as 'track' | 'playlist' | 'album', id: urlMatch[2] }
  }

  return null
}

async function getSpotifyAccessToken(clientId: string, clientSecret: string): Promise<string> {
  const creds = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Spotify access token request failed: ${text || res.statusText}`)
  }

  const payload = (await res.json()) as { access_token: string }
  return payload.access_token
}

async function resolveTrackIndividualMetadata(params: {
  artist: string
  title: string
  trackId?: string
  fallbackAlbum: string
  fallbackCover: string
}): Promise<{ album: string; coverUrl: string }> {
  let coverUrl = ''
  let album = params.fallbackAlbum

  // 1. FIRST PRIORITY FOR ARTWORK: Direct Official Spotify Track Artwork (100% accurate match from Spotify)
  if (params.trackId) {
    try {
      const prev = await getSpotifyInfoPreview(`https://open.spotify.com/track/${params.trackId}`)
      if (prev && prev.image && !prev.image.includes('mosaic.scdn.co')) {
        coverUrl = prev.image
      }
    } catch {
      // Ignore preview errors
    }
  }

  // 2. Query iTunes for real album name and fallback artwork
  try {
    const query = encodeURIComponent(`${params.artist} ${params.title}`)
    const res = await fetch(`https://itunes.apple.com/search?term=${query}&entity=song&limit=1`, {
      signal: AbortSignal.timeout(3000),
    })
    if (res.ok) {
      const json = (await res.json()) as { results?: Array<{ collectionName?: string; artworkUrl100?: string }> }
      const item = json.results?.[0]
      if (item) {
        if (item.collectionName) {
          album = sanitizeFilename(item.collectionName)
        }
        if (!coverUrl && item.artworkUrl100) {
          coverUrl = item.artworkUrl100.replace('100x100bb', '600x600bb')
        }
      }
    }
  } catch {
    // Ignore iTunes search error
  }

  return {
    album: album || params.fallbackAlbum,
    coverUrl: coverUrl || params.fallbackCover,
  }
}

async function enrichPlaylistTracksWithIndividualMetadata(
  jobs: SpotifyExtractedJob[],
  fallbackAlbum: string,
  fallbackCover: string
): Promise<SpotifyExtractedJob[]> {
  console.log(`[Spotify Metadata] Resolving individual album covers & metadata for ${jobs.length} tracks...`)
  const chunkSize = 15
  const enriched: SpotifyExtractedJob[] = []

  for (let i = 0; i < jobs.length; i += chunkSize) {
    const chunk = jobs.slice(i, i + chunkSize)
    const chunkResults = await Promise.all(
      chunk.map(async (job) => {
        const trackId = job.sourceUrl.replace(/^https:\/\/open\.spotify\.com\/track\//, '')
        const meta = await resolveTrackIndividualMetadata({
          artist: job.artist,
          title: job.title,
          trackId,
          fallbackAlbum,
          fallbackCover,
        })
        return {
          ...job,
          album: meta.album,
          coverUrl: meta.coverUrl,
        }
      })
    )
    enriched.push(...chunkResults)
  }

  console.log(`[Spotify Metadata] Finished resolving ${enriched.length} track covers.`)
  return enriched
}

export async function extractSpotifyJobs(params: {
  url: string
  clientId: string
  clientSecret: string
}): Promise<SpotifyExtractedJob[]> {
  console.log('\n========================================')
  console.log(`[Spotify Extract] Processing URL: ${params.url}`)
  console.log('========================================')

  const parsed = parseSpotifyUrl(params.url)
  if (!parsed) {
    console.error(`[Spotify Extract Error] Invalid Spotify URL format: "${params.url}"`)
    throw new Error('Please enter a valid Spotify track, playlist, or album link.')
  }

  console.log(`[Spotify Extract] Recognized type: "${parsed.type}" (ID: ${parsed.id})`)

  // 1. Single Track Handling
  if (parsed.type === 'track') {
    try {
      console.log(`[Spotify Extract] Fetching track metadata for: ${params.url}`)
      const preview = await getSpotifyInfoPreview(params.url)
      const tracks = await getSpotifyInfoTracks(params.url)
      let albumName = ''
      try {
        const rawData = await getSpotifyInfoData(params.url)
        albumName = rawData?.album?.name || ''
      } catch {
        albumName = 'Single'
      }

      const title = sanitizeFilename(preview.title || 'Track')
      const artist = sanitizeFilename(preview.artist || 'Unknown Artist')
      let album = sanitizeFilename(albumName || 'Single')
      let coverUrl = preview.image || ''

      // If album is generic or cover is missing, enrich from iTunes
      if (!coverUrl || album === 'Single' || album === 'Unknown Album') {
        const meta = await resolveTrackIndividualMetadata({
          artist,
          title,
          trackId: parsed.id,
          fallbackAlbum: album,
          fallbackCover: coverUrl,
        })
        album = meta.album
        coverUrl = meta.coverUrl
      }

      const duration = tracks[0]?.duration ? Math.floor(tracks[0].duration / 1000) : 0

      const trackJob: SpotifyExtractedJob = {
        jobId: `sp_${Buffer.from(parsed.id).toString('base64url').slice(0, 12)}`,
        title,
        artist,
        album,
        duration,
        coverUrl,
        sourceUrl: params.url,
        targetExtension: '.mp3',
        label: `${artist} - ${title} [MP3]`,
      }

      console.log(`[Spotify Extract] Successfully extracted track: "${trackJob.label}" (${duration}s)`)
      return [trackJob]
    } catch (err: any) {
      console.error(`[Spotify Extract Error] Failed to extract track: ${err.message || err}`)
      throw new Error(`Failed to extract track metadata: ${err.message || err}`)
    }
  }

  // 2. Playlist & Album Handling
  // Strategy A: Official Spotify Web API (if Client ID & Client Secret configured) -> Supports unlimited pagination (>100 tracks)
  if (params.clientId && params.clientSecret) {
    console.log(`[Spotify Extract] Attempting full extraction via Official Spotify Web API for ${parsed.type}...`)
    try {
      const token = await getSpotifyAccessToken(params.clientId, params.clientSecret)

      if (parsed.type === 'playlist') {
        let url = `https://api.spotify.com/v1/playlists/${parsed.id}/tracks?limit=100`
        let jobs: SpotifyExtractedJob[] = []
        let page = 1

        while (url) {
          console.log(`[Spotify API] Fetching playlist page ${page}...`)
          const res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
          })

          if (!res.ok) {
            const errText = await res.text().catch(() => res.statusText)
            console.warn(`[Spotify API Notice] HTTP ${res.status} on ${url}: ${errText}`)
            throw new Error(`Spotify API returned ${res.status}: ${res.statusText}`)
          }

          const payload = (await res.json()) as {
            items: Array<{
              track: {
                id: string | null
                name: string
                artists: Array<{ name: string }>
                album?: { name: string; images?: Array<{ url: string }> }
                duration_ms: number
              } | null
            }>
            next: string | null
          }

          for (const item of payload.items) {
            if (!item.track || !item.track.id) continue

            const t = item.track
            const title = sanitizeFilename(t.name)
            const artist = sanitizeFilename(t.artists.map((a) => a.name).join(' & ') || 'Unknown Artist')
            const album = sanitizeFilename(t.album?.name || 'Unknown Album')
            const duration = Math.floor(t.duration_ms / 1000)
            const coverUrl = t.album?.images?.[0]?.url || ''
            const sourceUrl = `https://open.spotify.com/track/${t.id}`

            jobs.push({
              jobId: `sp_${Buffer.from(t.id as string).toString('base64url').slice(0, 12)}`,
              title,
              artist,
              album,
              duration,
              coverUrl,
              sourceUrl,
              targetExtension: '.mp3',
              label: `${artist} - ${title} [MP3]`,
            })
          }

          url = payload.next || ''
          page++
        }

        if (jobs.length > 0) {
          console.log(`[Spotify Extract] Successfully extracted all ${jobs.length} tracks via Spotify Web API!`)
          return jobs
        }
      } else {
        // Album
        const albumRes = await fetch(`https://api.spotify.com/v1/albums/${parsed.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        })

        if (!albumRes.ok) {
          const errText = await albumRes.text().catch(() => albumRes.statusText)
          console.warn(`[Spotify API Notice] HTTP ${albumRes.status} on album: ${errText}`)
          throw new Error(`Spotify API returned ${albumRes.status}: ${albumRes.statusText}`)
        }

        const albumJson = (await albumRes.json()) as {
          name: string
          images: Array<{ url: string }>
          tracks: {
            items: Array<{
              id: string | null
              name: string
              artists: Array<{ name: string }>
              duration_ms: number
            }>
            next: string | null
          }
        }

        const album = sanitizeFilename(albumJson.name)
        const coverUrl = albumJson.images?.[0]?.url || ''
        const jobs: SpotifyExtractedJob[] = []
        let nextUrl = albumJson.tracks.next

        const addTracks = (items: typeof albumJson.tracks.items) => {
          for (const t of items) {
            if (!t.id) continue
            const title = sanitizeFilename(t.name)
            const artist = sanitizeFilename(t.artists.map((a) => a.name).join(' & ') || 'Unknown Artist')
            const duration = Math.floor(t.duration_ms / 1000)
            const sourceUrl = `https://open.spotify.com/track/${t.id}`

            jobs.push({
              jobId: `sp_${Buffer.from(t.id as string).toString('base64url').slice(0, 12)}`,
              title,
              artist,
              album,
              duration,
              coverUrl,
              sourceUrl,
              targetExtension: '.mp3',
              label: `${artist} - ${title} [MP3]`,
            })
          }
        }

        addTracks(albumJson.tracks.items)

        while (nextUrl) {
          const res = await fetch(nextUrl, {
            headers: { Authorization: `Bearer ${token}` },
          })
          if (!res.ok) break
          const payload = (await res.json()) as {
            items: typeof albumJson.tracks.items
            next: string | null
          }
          addTracks(payload.items)
          nextUrl = payload.next
        }

        if (jobs.length > 0) {
          console.log(`[Spotify Extract] Successfully extracted ${jobs.length} tracks from album via Spotify Web API!`)
          return jobs
        }
      }
    } catch (apiErr: any) {
      console.warn(`[Spotify Extract Notice] Official API attempt encountered: ${apiErr.message || apiErr}. Falling back to web scraper...`)
    }
  }

  // Strategy B: Direct Web Scraper (Fast credentials-free embed scraper; capped at 100 tracks by Spotify embed design)
  console.log(`[Spotify Extract] Attempting web scraper extraction for ${parsed.type}...`)
  try {
    const [preview, rawData, tracks] = await Promise.all([
      getSpotifyInfoPreview(params.url).catch((e: any) => {
        console.warn(`[Spotify Extract Debug] Preview fetch notice: ${e.message}`)
        return null
      }),
      getSpotifyInfoData(params.url).catch((e: any) => {
        console.warn(`[Spotify Extract Debug] Data fetch notice: ${e.message}`)
        return null
      }),
      getSpotifyInfoTracks(params.url).catch((e: any) => {
        console.warn(`[Spotify Extract Debug] Tracks fetch notice: ${e.message}`)
        return []
      }),
    ])

    const collectionName = rawData?.title || rawData?.name || preview?.title || (parsed.type === 'playlist' ? 'Playlist' : 'Album')
    const coverUrl = preview?.image || rawData?.coverArt?.sources?.[0]?.url || ''
    let jobs: SpotifyExtractedJob[] = []

    if (rawData?.trackList && Array.isArray(rawData.trackList) && rawData.trackList.length > 0) {
      for (const t of rawData.trackList) {
        const trackId = t.uri ? t.uri.replace(/^spotify:track:/, '') : (t.uid || Math.random().toString(36).slice(2))
        const title = sanitizeFilename(t.title || 'Track')
        const artist = sanitizeFilename(t.subtitle || 'Unknown Artist')
        const album = sanitizeFilename(collectionName)
        const duration = t.duration ? Math.floor(t.duration / 1000) : 0
        const sourceUrl = t.uri ? `https://open.spotify.com/track/${trackId}` : params.url

        jobs.push({
          jobId: `sp_${Buffer.from(trackId).toString('base64url').slice(0, 12)}`,
          title,
          artist,
          album,
          duration,
          coverUrl,
          sourceUrl,
          targetExtension: '.mp3',
          label: `${artist} - ${title} [MP3]`,
        })
      }
    } else if (tracks && tracks.length > 0) {
      for (const t of tracks) {
        const trackId = t.uri ? t.uri.replace(/^spotify:track:/, '') : Math.random().toString(36).slice(2)
        const title = sanitizeFilename(t.name || 'Track')
        const artist = sanitizeFilename(t.artist || 'Unknown Artist')
        const album = sanitizeFilename(collectionName)
        const duration = t.duration ? Math.floor(t.duration / 1000) : 0
        const sourceUrl = t.uri ? `https://open.spotify.com/track/${trackId}` : params.url

        jobs.push({
          jobId: `sp_${Buffer.from(trackId).toString('base64url').slice(0, 12)}`,
          title,
          artist,
          album,
          duration,
          coverUrl,
          sourceUrl,
          targetExtension: '.mp3',
          label: `${artist} - ${title} [MP3]`,
        })
      }
    }

    if (jobs.length > 0) {
      if (parsed.type === 'playlist') {
        // Resolve each individual song's real album name and real album art
        jobs = await enrichPlaylistTracksWithIndividualMetadata(jobs, collectionName, coverUrl)
      }
      console.log(`[Spotify Extract] Extracted ${jobs.length} tracks from "${collectionName}" via web scraper.`)
      return jobs
    }
  } catch (webErr: any) {
    console.error(`[Spotify Extract Error] Web scraper failed: ${webErr.message || webErr}`)
  }

  console.error(`[Spotify Extract Error] Could not extract tracks from Spotify link: ${params.url}`)
  throw new Error(`Could not extract tracks from Spotify ${parsed.type}. Please check the link or try again.`)
}

async function fetchMusicBrainzMbid(title: string, artist: string): Promise<string | null> {
  const query = `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}"`
  const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(query)}&fmt=json`
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Convertibrate/1.0.0 ( russellabiaga@gmail.com )',
      },
    })
    if (!res.ok) {
      return null
    }
    const json = (await res.json()) as { recordings?: Array<{ releases?: Array<{ id: string }> }> }
    if (json.recordings && json.recordings.length > 0) {
      for (const rec of json.recordings) {
        if (rec.releases && rec.releases.length > 0) {
          for (const rel of rec.releases) {
            if (rel.id) {
              return rel.id
            }
          }
        }
      }
    }
    return null
  } catch {
    return null
  }
}

async function fetchCoverArtUrl(mbid: string): Promise<string | null> {
  const url = `https://coverartarchive.org/release/${mbid}/front`
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
    })
    if (res.ok) {
      return res.url
    }
    return null
  } catch {
    return null
  }
}

async function downloadImageToTemp(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Failed to download image: ${res.statusText}`)
  }
  const arrayBuffer = await res.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)
  const tempDir = path.join(os.tmpdir(), 'convertibrate_covers')
  await fs.mkdir(tempDir, { recursive: true })

  let ext = '.jpg'
  const contentType = res.headers.get('content-type')
  if (contentType?.includes('png')) {
    ext = '.png'
  } else if (contentType?.includes('webp')) {
    ext = '.webp'
  }

  const tempPath = path.join(tempDir, `cover_${Date.now()}_${Math.floor(Math.random() * 10000)}${ext}`)
  await fs.writeFile(tempPath, buffer)
  return tempPath
}

async function embedCoverAndMetadata(params: {
  ffmpegPath: string
  inputAudioPath: string
  coverImagePath: string
  title: string
  artist: string
  album: string
  lyrics?: string
  outputPath: string
}): Promise<void> {
  const metadataArgs: string[] = [
    '-metadata',
    `title=${params.title}`,
    '-metadata',
    `artist=${params.artist}`,
    '-metadata',
    `album=${params.album}`,
  ]

  if (params.lyrics) {
    metadataArgs.push('-metadata', `lyrics=${params.lyrics}`)
  }

  const args = [
    '-hide_banner',
    '-v',
    'error',
    '-i',
    params.inputAudioPath,
    '-i',
    params.coverImagePath,
    '-map',
    '0:0',
    '-map',
    '1:0',
    '-c',
    'copy',
    '-id3v2_version',
    '3',
    '-metadata:s:v',
    'title="Album cover"',
    '-metadata:s:v',
    'comment="Cover (front)"',
    ...metadataArgs,
    '-y',
    params.outputPath,
  ]

  return await new Promise((resolve, reject) => {
    const child = spawn(params.ffmpegPath, args, {
      stdio: 'ignore',
      windowsHide: true,
    })
    child.once('error', (err) => reject(err))
    child.once('close', (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`ffmpeg metadata embedding failed with exit code ${code}`))
      }
    })
  })
}

export async function runSpotifyConversion(context: SpotifyConversionContext): Promise<SpotifyConversionResult> {
  const summary: RunSummary = {
    converted: 0,
    converted_copy: 0,
    converted_fallback: 0,
    skipped: 0,
    failed: 0,
    canceled: 0,
    renamed: 0,
    overwritten: 0,
    skipped_existing: 0,
  }

  const historyJobs: HistoryJob[] = []

  for (let idx = 0; idx < context.jobs.length; idx++) {
    const job = context.jobs[idx]
    console.log(`\n[Spotify Downloader ${idx + 1}/${context.jobs.length}] Starting "${job.label}"`)
    const outputPath = context.resolvedOutputs.get(job.jobId)
    if (!outputPath) {
      console.warn(`[Spotify Downloader] Skipped "${job.label}" due to conflict policy.`)
      summary.skipped += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Skipped',
        detail: 'Output skipped due to conflict policy.',
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Skipped',
        progress: 0,
        detail: 'Skipped existing output',
        etaSeconds: 0,
      })
      continue
    }

    if (context.signal.aborted) {
      console.log(`[Spotify Downloader] Canceled by user before starting "${job.label}"`)
      summary.canceled += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Canceled',
        detail: 'Canceled before start',
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Canceled',
        progress: 0,
        detail: 'Canceled before start',
        etaSeconds: 0,
      })
      continue
    }

    context.onStatus({
      jobId: job.jobId,
      status: 'Converting',
      progress: 0,
      detail: 'Resolving high-res cover art',
      etaSeconds: 0,
    })

    // 1. Resolve Cover Art (Track Album Art / iTunes -> MusicBrainz -> Cover Art Archive)
    let finalCoverUrl = job.coverUrl

    if (!finalCoverUrl || finalCoverUrl.includes('mosaic.scdn.co')) {
      try {
        const trackId = job.sourceUrl.replace(/^https:\/\/open\.spotify\.com\/track\//, '')
        const meta = await resolveTrackIndividualMetadata({
          artist: job.artist,
          title: job.title,
          trackId,
          fallbackAlbum: job.album,
          fallbackCover: '',
        })
        if (meta.coverUrl) {
          finalCoverUrl = meta.coverUrl
          if (meta.album && meta.album !== job.album) {
            job.album = meta.album
          }
        }
      } catch (err: any) {
        console.warn(`[Cover Art Resolve Notice] ${err.message || err}`)
      }
    }

    if (!finalCoverUrl) {
      try {
        context.onLog(`Searching MusicBrainz for "${job.artist} - ${job.title}"...`)
        const mbid = await fetchMusicBrainzMbid(job.title, job.artist)
        if (mbid) {
          context.onLog(`Found MusicBrainz MBID: ${mbid}. Fetching Cover Art Archive url...`)
          const archiveUrl = await fetchCoverArtUrl(mbid)
          if (archiveUrl) {
            finalCoverUrl = archiveUrl
            context.onLog(`Resolved Cover Art Archive URL: ${archiveUrl}`)
          }
        }
      } catch (err: any) {
        console.warn(`[Spotify Cover Warning] ${err.message || err}`)
        context.onLog(`Cover art resolution warning: ${err.message || err}`)
      }
    }

    if (context.signal.aborted) continue

    // 2. Download Cover Image
    let tempCoverPath = ''
    if (finalCoverUrl) {
      try {
        context.onLog(`Downloading cover art from: ${finalCoverUrl}`)
        tempCoverPath = await downloadImageToTemp(finalCoverUrl)
      } catch (err: any) {
        console.warn(`[Spotify Cover Download Warning] ${err.message || err}`)
        context.onLog(`Warning: Failed to download cover art. Falling back to default ID3 tagging. Error: ${err.message}`)
      }
    }

    if (context.signal.aborted) {
      if (tempCoverPath) await fs.unlink(tempCoverPath).catch(() => undefined)
      continue
    }

    // 3. Search & Download track from YouTube using yt-dlp
    context.onStatus({
      jobId: job.jobId,
      status: 'Converting',
      progress: 10,
      detail: 'Downloading audio stream from YouTube',
      etaSeconds: 0,
    })

    const searchUrl = `ytsearch1:${job.artist} - ${job.title}`
    const tempAudioDir = path.join(os.tmpdir(), 'convertibrate_spotify_temp')
    await fs.mkdir(tempAudioDir, { recursive: true })
    const tempAudioPath = path.join(tempAudioDir, `audio_${job.jobId}_${Date.now()}.mp3`)

    console.log(`[Spotify yt-dlp] Searching & downloading YouTube audio for "${job.artist} - ${job.title}"`)
    context.onLog(`Searching YouTube for "${job.artist} - ${job.title}"`)

    const ytResult = await runYoutubeJob({
      ytDlpPath: context.ytDlpPath,
      ffmpegPath: context.ffmpegPath,
      sourceUrl: searchUrl,
      targetExtension: '.mp3',
      outputPath: tempAudioPath,
      signal: context.signal,
      onProgress: ({ progress, etaSeconds, detail }) => {
        // Map 0-90% of yt-dlp download progress to 10-85% total progress
        const scaledProgress = 10 + progress * 0.75
        context.onStatus({
          jobId: job.jobId,
          status: 'Converting',
          progress: Math.floor(scaledProgress),
          detail: `YouTube: ${detail}`,
          etaSeconds,
        })
      },
    })

    if (ytResult.aborted || context.signal.aborted) {
      console.log(`[Spotify Downloader] Track "${job.label}" was canceled by user.`)
      summary.canceled += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Canceled',
        detail: 'Canceled by user',
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Canceled',
        progress: 0,
        detail: 'Canceled by user',
        etaSeconds: 0,
      })
      if (tempCoverPath) await fs.unlink(tempCoverPath).catch(() => undefined)
      await fs.unlink(tempAudioPath).catch(() => undefined)
      continue
    }

    if (!ytResult.ok) {
      console.error(`[Spotify Downloader Error] YouTube audio download failed for "${job.label}":`, ytResult.error)
      summary.failed += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Failed',
        detail: ytResult.error,
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Failed',
        progress: 0,
        detail: ytResult.error,
        etaSeconds: 0,
      })
      context.onLog(`Failed download for ${job.label}: ${ytResult.error}`)
      if (tempCoverPath) await fs.unlink(tempCoverPath).catch(() => undefined)
      continue
    }

    context.onStatus({
      jobId: job.jobId,
      status: 'Converting',
      progress: 90,
      detail: 'Embedding cover art and tags',
      etaSeconds: 0,
    })

    // 4. Fetch Lyrics & Subtitles (if enabled in settings)
    const settings = getSettings()
    let plainLyricsToEmbed: string | undefined
    if (settings.download_lrc_files || settings.embed_lyrics) {
      try {
        context.onLog(`Searching lyrics for "${job.artist} - ${job.title}"...`)
        const lyrics = await fetchLyrics({
          artist: job.artist,
          title: job.title,
          album: job.album,
          duration: job.duration,
        })

        if (lyrics.syncedLyrics && settings.download_lrc_files) {
          const lrcPath = await saveLrcFile(outputPath, lyrics.syncedLyrics)
          console.log(`[Spotify Lyrics] Saved synced lyrics (.lrc): "${lrcPath}"`)
          context.onLog(`Saved synchronized subtitles: ${path.basename(lrcPath)}`)
        }

        if (lyrics.plainLyrics && settings.embed_lyrics) {
          plainLyricsToEmbed = lyrics.plainLyrics
          console.log(`[Spotify Lyrics] Embedding plain lyrics into tags for "${job.label}"`)
        }
      } catch (lyricsErr: any) {
        console.warn(`[Spotify Lyrics Warning] Could not fetch lyrics for "${job.label}": ${lyricsErr.message || lyricsErr}`)
      }
    }

    // 5. Embed Cover Art, ID3 Metadata & Lyrics
    try {
      if (tempCoverPath && existsSync(tempCoverPath)) {
        console.log(`[Spotify Downloader] Embedding cover art into "${outputPath}"`)
        context.onLog(`Merging audio and cover art into final file: ${outputPath}`)
        await embedCoverAndMetadata({
          ffmpegPath: context.ffmpegPath,
          inputAudioPath: tempAudioPath,
          coverImagePath: tempCoverPath,
          title: job.title,
          artist: job.artist,
          album: job.album,
          lyrics: plainLyricsToEmbed,
          outputPath,
        })
      } else {
        // Fallback: If no cover art could be downloaded, just rename temp audio file directly
        console.log(`[Spotify Downloader] No cover art found. Saving track directly: ${outputPath}`)
        context.onLog(`No cover art to embed. Saving track directly: ${outputPath}`)
        renameSync(tempAudioPath, outputPath)
      }

      summary.converted += 1
      summary.converted_fallback += 1 // Spotify download always converts to MP3 fallback

      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Done',
        outputPath,
      })

      context.onStatus({
        jobId: job.jobId,
        status: 'Done',
        progress: 100,
        detail: `Saved: ${path.basename(outputPath)}`,
        etaSeconds: 0,
        outputPath,
      })

      console.log(`[Spotify Downloader Success] "${job.label}" saved to ${outputPath}`)
      context.onLog(`Successfully converted: ${job.label} -> ${path.basename(outputPath)}`)
    } catch (err: any) {
      console.error(`[Spotify Downloader Error] ffmpeg tag embedding failed for "${job.label}":`, err.message || err)
      summary.failed += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Failed',
        detail: err.message || 'ffmpeg tag embedding failed',
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Failed',
        progress: 0,
        detail: err.message || 'ffmpeg tag embedding failed',
        etaSeconds: 0,
      })
      context.onLog(`ffmpeg error on ${job.label}: ${err.message}`)
    } finally {
      // Clean up temp files
      if (tempCoverPath) await fs.unlink(tempCoverPath).catch(() => undefined)
      await fs.unlink(tempAudioPath).catch(() => undefined)
    }
  }

  console.log(`\n[Spotify Downloader Run Finished] Summary: Done: ${summary.converted}, Failed: ${summary.failed}, Skipped: ${summary.skipped}, Canceled: ${summary.canceled}\n`)
  return { summary, historyJobs }
}
