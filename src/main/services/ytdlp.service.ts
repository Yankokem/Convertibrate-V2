import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import { existsSync, renameSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  type HistoryJob,
  type JobStatus,
  type RunSummary,
  type TargetExtension,
  type YoutubeExtractedJob,
  type YoutubeRunJobInput,
} from '../../shared/ipc'
import { sanitizeFilename, sanitizeYoutubeUrl } from '../utils/sanitizer'
import { assertSafeYoutubeUrl } from './validator.service'

interface YoutubeConversionContext {
  runId: string
  jobs: YoutubeRunJobInput[]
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

export interface YoutubeConversionResult {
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

function parseEtaToSeconds(raw: string): number {
  if (!raw) {
    return 0
  }

  const parts = raw.split(':').map((part) => Number(part))
  if (parts.some((part) => Number.isNaN(part))) {
    return 0
  }

  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }

  if (parts.length === 2) {
    return parts[0] * 60 + parts[1]
  }

  return parts[0] ?? 0
}

function makeOutputTemplate(outputPath: string): string {
  return `${outputPath.slice(0, outputPath.length - path.extname(outputPath).length)}.%(ext)s`
}

async function resolveProducedFile(outputPath: string): Promise<string | null> {
  if (existsSync(outputPath)) {
    return outputPath
  }

  const directory = path.dirname(outputPath)
  const baseStem = path.basename(outputPath, path.extname(outputPath))
  const files = await fs.readdir(directory).catch(() => [])

  const matches = files
    .filter((name) => path.basename(name, path.extname(name)) === baseStem)
    .map((name) => path.join(directory, name))

  if (!matches.length) {
    return null
  }

  const stats = await Promise.all(
    matches.map(async (filePath) => ({
      filePath,
      stat: await fs.stat(filePath),
    })),
  )

  stats.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
  return stats[0]?.filePath ?? null
}

export async function extractYoutubeJobs(params: {
  ytDlpPath: string
  url: string
  targetExtension: TargetExtension
}): Promise<YoutubeExtractedJob[]> {
  const sanitized = sanitizeYoutubeUrl(params.url)
  assertSafeYoutubeUrl(sanitized)

  const command = [
    '--dump-single-json',
    '--flat-playlist',
    '--no-warnings',
    '--skip-download',
    sanitized,
  ]

  const completed = await runCommandCapture(params.ytDlpPath, command)
  if (completed.code !== 0) {
    throw new Error(completed.stderr.trim() || 'yt-dlp could not inspect URL')
  }

  const payload = JSON.parse(completed.stdout) as {
    title?: string
    webpage_url?: string
    id?: string
    entries?: Array<{
      id?: string
      title?: string
      webpage_url?: string
      url?: string
    }>
  }

  const extension = params.targetExtension

  const fromEntry = (entry: {
    id?: string
    title?: string
    webpage_url?: string
    url?: string
  }): YoutubeExtractedJob | null => {
    const sourceUrl = entry.webpage_url || (entry.url ? `https://www.youtube.com/watch?v=${entry.url}` : '')
    if (!sourceUrl) {
      return null
    }

    const title = sanitizeFilename(entry.title || entry.id || 'video')
    const idSeed = entry.id || sourceUrl

    return {
      jobId: `yt_${Buffer.from(idSeed).toString('base64url').slice(0, 12)}`,
      sourceUrl,
      title,
      targetExtension: extension,
      label: `${title} [${extension.slice(1).toUpperCase()}]`,
    }
  }

  if (Array.isArray(payload.entries) && payload.entries.length > 0) {
    return payload.entries.map(fromEntry).filter((item): item is YoutubeExtractedJob => item !== null)
  }

  const fallbackSource = payload.webpage_url || sanitized
  const fallbackTitle = sanitizeFilename(payload.title || payload.id || 'video')

  return [
    {
      jobId: `yt_${Buffer.from(fallbackSource).toString('base64url').slice(0, 12)}`,
      sourceUrl: fallbackSource,
      title: fallbackTitle,
      targetExtension: extension,
      label: `${fallbackTitle} [${extension.slice(1).toUpperCase()}]`,
    },
  ]
}

export async function runYoutubeJob(params: {
  ytDlpPath: string
  ffmpegPath: string
  sourceUrl: string
  targetExtension: TargetExtension
  outputPath: string
  signal: AbortSignal
  onProgress: (payload: { progress: number; etaSeconds: number; detail: string }) => void
}): Promise<{ ok: boolean; aborted: boolean; error: string }> {
  const outputTemplate = makeOutputTemplate(params.outputPath)

  const formatArgs =
    params.targetExtension === '.mp3'
      ? ['-f', 'bestaudio/best', '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '0']
      : ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4']

  const args = [
    '--newline',
    '--no-warnings',
    '--ffmpeg-location',
    path.dirname(params.ffmpegPath),
    '-o',
    outputTemplate,
    ...formatArgs,
    params.sourceUrl,
  ]

  return await new Promise((resolve) => {
    const child = spawn(params.ytDlpPath, args, {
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

    const parseDownloadLine = (line: string): void => {
      const progressMatch = line.match(/\[download\]\s+([\d.]+)%/)
      const etaMatch = line.match(/ETA\s+([\d:]+)/)

      if (progressMatch) {
        const progress = Number(progressMatch[1])
        const scaled = Math.max(0, Math.min(90, Number.isFinite(progress) ? progress * 0.9 : 0))
        params.onProgress({
          progress: scaled,
          etaSeconds: parseEtaToSeconds(etaMatch?.[1] ?? ''),
          detail: 'Downloading',
        })
      }

      if (line.includes('[ExtractAudio]') || line.includes('Post-process')) {
        params.onProgress({ progress: 95, etaSeconds: 0, detail: 'Post-processing' })
      }
    }

    const stdoutReader = createInterface({ input: child.stdout })
    stdoutReader.on('line', parseDownloadLine)

    const stderrReader = createInterface({ input: child.stderr })
    stderrReader.on('line', (line) => {
      const clean = line.trim()
      if (!clean) {
        return
      }
      stderrLines.push(clean)
      parseDownloadLine(clean)
    })

    child.once('error', (error) => {
      params.signal.removeEventListener('abort', terminate)
      resolve({ ok: false, aborted: false, error: `Unable to start yt-dlp: ${error.message}` })
    })

    child.once('close', async (code) => {
      params.signal.removeEventListener('abort', terminate)
      stdoutReader.close()
      stderrReader.close()

      if (aborted || params.signal.aborted) {
        resolve({ ok: false, aborted: true, error: 'Canceled by user' })
        return
      }

      if (code !== 0) {
        resolve({
          ok: false,
          aborted: false,
          error: stderrLines.at(-1) ?? 'yt-dlp failed',
        })
        return
      }

      const produced = await resolveProducedFile(params.outputPath)
      if (!produced) {
        resolve({ ok: false, aborted: false, error: 'yt-dlp finished but no output file was produced' })
        return
      }

      if (path.resolve(produced) !== path.resolve(params.outputPath)) {
        renameSync(produced, params.outputPath)
      }

      params.onProgress({ progress: 100, etaSeconds: 0, detail: 'Completed' })
      resolve({ ok: true, aborted: false, error: '' })
    })
  })
}

export async function runYoutubeConversion(context: YoutubeConversionContext): Promise<YoutubeConversionResult> {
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

  for (const job of context.jobs) {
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
      status: 'Converting',
      progress: 0,
      detail: 'Preparing download',
      etaSeconds: 0,
    })

    const result = await runYoutubeJob({
      ytDlpPath: context.ytDlpPath,
      ffmpegPath: context.ffmpegPath,
      sourceUrl: job.sourceUrl,
      targetExtension: job.targetExtension,
      outputPath,
      signal: context.signal,
      onProgress: ({ progress, etaSeconds, detail }) => {
        context.onStatus({
          jobId: job.jobId,
          status: 'Converting',
          progress,
          detail,
          etaSeconds,
        })
      },
    })

    if (result.aborted) {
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

    if (!result.ok) {
      summary.failed += 1
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: 'Failed',
        detail: result.error,
      })
      context.onStatus({
        jobId: job.jobId,
        status: 'Failed',
        progress: 0,
        detail: result.error,
        etaSeconds: 0,
      })
      context.onLog(`Failed ${job.label}: ${result.error}`)
      continue
    }

    summary.converted += 1
    if (job.targetExtension === '.mp3') {
      summary.converted_fallback += 1
    } else {
      summary.converted_copy += 1
    }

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

    context.onLog(`Converted ${job.label} -> ${path.basename(outputPath)}`)
  }

  return { summary, historyJobs }
}
