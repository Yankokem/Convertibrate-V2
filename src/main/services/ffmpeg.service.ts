import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  type FallbackProfile,
  type HistoryJob,
  type JobStatus,
  type LocalRunJobInput,
  type RunSummary,
} from '../../shared/ipc'

const VIDEO_CODECS_MP4_COPY_SAFE = new Set(['h264', 'hevc', 'mpeg4', 'av1', 'vp9'])
const AUDIO_CODECS_MP4_COPY_SAFE = new Set(['aac', 'mp3', 'alac', 'ac3', 'eac3'])
const SUBTITLE_CODECS_MP4_COPY_SAFE = new Set(['mov_text', 'tx3g'])

const PRESET_BY_PROFILE: Record<FallbackProfile, string> = {
  Archive: 'slow',
  Web: 'medium',
  Fast: 'ultrafast',
}

export interface ProbeResult {
  ok: boolean
  error: string
  duration: number
  videoCopySafe: boolean
  audioCopySafe: boolean
  subtitleCopySafe: boolean
  blockers: string[]
}

export interface PreviewData {
  filename: string
  duration: string
  videoCodec: string
  audioCodec: string
  resolution: string
  thumbnailPath: string
}

interface FFmpegRunResult {
  aborted: boolean
  ok: boolean
  error: string
}

interface LocalConversionContext {
  runId: string
  jobs: LocalRunJobInput[]
  resolvedOutputs: Map<string, string>
  ffmpegPath: string
  ffprobePath: string
  allowLosslessFallback: boolean
  profile: FallbackProfile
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

export interface LocalConversionResult {
  summary: RunSummary
  historyJobs: HistoryJob[]
}

async function runCommandCapture(command: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })

    let stdout = ''
    let stderr = ''

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8')
    })

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8')
    })

    child.once('error', (error) => reject(error))
    child.once('close', (code) => {
      resolve({
        code: code ?? -1,
        stdout,
        stderr,
      })
    })
  })
}

function parseTimeToSeconds(value: string): number {
  const [hh, mm, ss] = value.split(':')
  if (!hh || !mm || !ss) {
    return 0
  }

  const parsed = Number(hh) * 3600 + Number(mm) * 60 + Number(ss)
  return Number.isFinite(parsed) ? parsed : 0
}

export function secondsToHms(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '--:--'
  }

  const seconds = Math.floor(value)
  const hh = Math.floor(seconds / 3600)
  const mm = Math.floor((seconds % 3600) / 60)
  const ss = seconds % 60

  if (hh > 0) {
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  }

  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

export async function probeFile(ffprobePath: string, mediaPath: string): Promise<ProbeResult> {
  const command = [
    '-v',
    'error',
    '-show_entries',
    'format=duration:stream=codec_type,codec_name',
    '-of',
    'json',
    mediaPath,
  ]

  const completed = await runCommandCapture(ffprobePath, command)
  if (completed.code !== 0) {
    return {
      ok: false,
      error: completed.stderr.trim() || 'ffprobe failed',
      duration: 0,
      videoCopySafe: false,
      audioCopySafe: false,
      subtitleCopySafe: false,
      blockers: [],
    }
  }

  let payload: {
    streams?: Array<{ codec_type?: string; codec_name?: string }>
    format?: { duration?: string | number }
  }
  try {
    payload = JSON.parse(completed.stdout) as typeof payload
  } catch {
    return {
      ok: false,
      error: 'Unable to parse ffprobe output',
      duration: 0,
      videoCopySafe: false,
      audioCopySafe: false,
      subtitleCopySafe: false,
      blockers: [],
    }
  }

  const streams = payload.streams ?? []
  if (!streams.length) {
    return {
      ok: false,
      error: 'No media streams found',
      duration: 0,
      videoCopySafe: false,
      audioCopySafe: false,
      subtitleCopySafe: false,
      blockers: [],
    }
  }

  let videoCopySafe = true
  let audioCopySafe = true
  let subtitleCopySafe = true
  const blockers: string[] = []

  for (const stream of streams) {
    const codecType = stream.codec_type ?? ''
    const codecName = (stream.codec_name ?? '').toLowerCase()

    if (codecType === 'video' && !VIDEO_CODECS_MP4_COPY_SAFE.has(codecName)) {
      videoCopySafe = false
      blockers.push(`video:${codecName}`)
    }

    if (codecType === 'audio' && !AUDIO_CODECS_MP4_COPY_SAFE.has(codecName)) {
      audioCopySafe = false
      blockers.push(`audio:${codecName}`)
    }

    if (codecType === 'subtitle' && !SUBTITLE_CODECS_MP4_COPY_SAFE.has(codecName)) {
      subtitleCopySafe = false
      blockers.push(`subtitle:${codecName}`)
    }
  }

  const duration = Number(payload.format?.duration ?? 0)

  return {
    ok: true,
    error: '',
    duration: Number.isFinite(duration) ? duration : 0,
    videoCopySafe,
    audioCopySafe,
    subtitleCopySafe,
    blockers,
  }
}

export async function loadPreviewData(ffmpegPath: string, ffprobePath: string, mediaPath: string): Promise<PreviewData> {
  const command = [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,codec_name,width,height:format=duration',
    '-of',
    'json',
    mediaPath,
  ]

  const completed = await runCommandCapture(ffprobePath, command)
  if (completed.code !== 0) {
    throw new Error(completed.stderr.trim() || 'Unable to load preview metadata')
  }

  const payload = JSON.parse(completed.stdout) as {
    streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number }>
    format?: { duration?: string | number }
  }

  let videoCodec = '-'
  let audioCodec = '-'
  let resolution = '-'

  for (const stream of payload.streams ?? []) {
    if (stream.codec_type === 'video' && videoCodec === '-') {
      videoCodec = stream.codec_name ?? '-'
      if (stream.width && stream.height) {
        resolution = `${stream.width}x${stream.height}`
      }
      continue
    }

    if (stream.codec_type === 'audio' && audioCodec === '-') {
      audioCodec = stream.codec_name ?? '-'
    }
  }

  const thumbDir = path.join(os.tmpdir(), 'convertibrate_previews')
  if (!existsSync(thumbDir)) {
    mkdirSync(thumbDir, { recursive: true })
  }

  const thumbnailPath = path.join(thumbDir, `preview_${Date.now()}.png`)
  const thumbResult = await runCommandCapture(ffmpegPath, [
    '-hide_banner',
    '-v',
    'error',
    '-ss',
    '00:00:01',
    '-i',
    mediaPath,
    '-frames:v',
    '1',
    '-y',
    thumbnailPath,
  ])

  const duration = Number(payload.format?.duration ?? 0)

  return {
    filename: path.basename(mediaPath),
    duration: secondsToHms(duration),
    videoCodec,
    audioCodec,
    resolution,
    thumbnailPath: thumbResult.code === 0 && existsSync(thumbnailPath) ? thumbnailPath : '',
  }
}

async function runFfmpegJob(params: {
  ffmpegPath: string
  inputPath: string
  outputPath: string
  duration: number
  codecArgs: string[]
  detail: string
  signal: AbortSignal
  onProgress: (payload: { progress: number; etaSeconds: number }) => void
}): Promise<FFmpegRunResult> {
  const tempOutput = `${params.outputPath}.tmp.mp4`
  const args = [
    '-hide_banner',
    '-v',
    'error',
    '-progress',
    'pipe:1',
    '-i',
    params.inputPath,
    '-map',
    '0',
    ...params.codecArgs,
    '-movflags',
    '+faststart',
    '-y',
    tempOutput,
  ]

  return await new Promise((resolve) => {
    const child = spawn(params.ffmpegPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })

    let aborted = false
    const stderrLines: string[] = []

    const terminate = () => {
      aborted = true
      if (!child.killed) {
        child.kill('SIGTERM')
      }
    }

    if (params.signal.aborted) {
      terminate()
    }

    params.signal.addEventListener('abort', terminate, { once: true })

    const stdoutReader = createInterface({ input: child.stdout })
    stdoutReader.on('line', (line) => {
      const [key, value] = line.split('=', 2)
      if (!key || !value) {
        return
      }

      if (key === 'out_time' && params.duration > 0) {
        const currentSeconds = parseTimeToSeconds(value)
        const progress = Math.max(0, Math.min(100, (currentSeconds / params.duration) * 100))
        params.onProgress({
          progress,
          etaSeconds: Math.max(0, params.duration - currentSeconds),
        })
      }

      if (key === 'progress' && value === 'end') {
        params.onProgress({ progress: 100, etaSeconds: 0 })
      }
    })

    const stderrReader = createInterface({ input: child.stderr })
    stderrReader.on('line', (line) => {
      const clean = line.trim()
      if (clean) {
        stderrLines.push(clean)
      }
    })

    child.once('error', (error) => {
      params.signal.removeEventListener('abort', terminate)
      if (existsSync(tempOutput)) {
        rmSync(tempOutput, { force: true })
      }
      resolve({ aborted: false, ok: false, error: `Unable to start ffmpeg: ${error.message}` })
    })

    child.once('close', (code) => {
      params.signal.removeEventListener('abort', terminate)
      stdoutReader.close()
      stderrReader.close()

      if (aborted || params.signal.aborted) {
        if (existsSync(tempOutput)) {
          rmSync(tempOutput, { force: true })
        }
        resolve({ aborted: true, ok: false, error: 'Canceled by user' })
        return
      }

      if (code !== 0) {
        if (existsSync(tempOutput)) {
          rmSync(tempOutput, { force: true })
        }
        resolve({
          aborted: false,
          ok: false,
          error: stderrLines.at(-1) ?? `${params.detail} failed`,
        })
        return
      }

      renameSync(tempOutput, params.outputPath)
      resolve({ aborted: false, ok: true, error: '' })
    })
  })
}

export async function runLocalConversion(context: LocalConversionContext): Promise<LocalConversionResult> {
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

  for (let index = 0; index < context.jobs.length; index += 1) {
    const job = context.jobs[index]
    const outputPath = context.resolvedOutputs.get(job.jobId)

    if (!outputPath) {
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
      status: 'Probing',
      progress: 0,
      detail: 'Checking stream compatibility',
      etaSeconds: 0,
    })

    const probe = await probeFile(context.ffprobePath, job.inputPath)
    if (!probe.ok) {
      summary.failed += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Failed',
        detail: probe.error,
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Failed',
        progress: 0,
        detail: probe.error,
        etaSeconds: 0,
      })
      context.onLog(`Failed ${job.label}: ${probe.error}`)
      continue
    }

    const needsFallback = !(probe.videoCopySafe && probe.audioCopySafe && probe.subtitleCopySafe)
    if (needsFallback && !context.allowLosslessFallback) {
      const reason = `Incompatible for direct stream copy: ${probe.blockers.join(', ')}`
      summary.skipped += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Skipped',
        detail: reason,
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Skipped',
        progress: 0,
        detail: reason,
        etaSeconds: 0,
      })
      context.onLog(`Skipped ${job.label}: ${reason}`)
      continue
    }

    const codecArgs = needsFallback
      ? [
          '-c:v',
          'libx264',
          '-qp',
          '0',
          '-preset',
          PRESET_BY_PROFILE[context.profile],
          '-c:a',
          'alac',
          ...(probe.subtitleCopySafe ? ['-c:s', 'copy'] : ['-sn']),
        ]
      : ['-c', 'copy']

    const detail = needsFallback ? `Fallback lossless (${probe.blockers.join(', ')})` : 'Stream copy'

    context.onStatus({
      jobId: job.jobId,
      status: 'Converting',
      progress: 0,
      detail,
      etaSeconds: 0,
    })

    const conversionResult = await runFfmpegJob({
      ffmpegPath: context.ffmpegPath,
      inputPath: job.inputPath,
      outputPath,
      duration: probe.duration,
      codecArgs,
      detail,
      signal: context.signal,
      onProgress: ({ progress, etaSeconds }) => {
        context.onStatus({
          jobId: job.jobId,
          status: 'Converting',
          progress,
          detail,
          etaSeconds,
        })
      },
    })

    if (conversionResult.aborted) {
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
      continue
    }

    if (!conversionResult.ok) {
      summary.failed += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Failed',
        detail: conversionResult.error,
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Failed',
        progress: 0,
        detail: conversionResult.error,
        etaSeconds: 0,
      })
      context.onLog(`Failed ${job.label}: ${conversionResult.error}`)
      continue
    }

    summary.converted += 1
    if (needsFallback) {
      summary.converted_fallback += 1
    } else {
      summary.converted_copy += 1
    }

    historyJobs.push({
      jobId: job.jobId,
      label: job.label,
      status: 'Done',
      outputPath,
      detail,
    })

    context.onStatus({
      jobId: job.jobId,
      status: 'Done',
      progress: 100,
      detail: `Saved: ${path.basename(outputPath)}`,
      etaSeconds: 0,
      outputPath,
    })

    context.onLog(`Converted ${job.label} -> ${path.basename(outputPath)}`)
  }

  await fs.mkdir(path.dirname(context.ffmpegPath), { recursive: true }).catch(() => undefined)

  return {
    summary,
    historyJobs,
  }
}
