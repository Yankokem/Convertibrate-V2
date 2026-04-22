import { ipcMain, shell } from 'electron'
import { promises as fs } from 'node:fs'
import {
  IPC,
  type ConversionDoneEvent,
  type ConversionLogEvent,
  type ConversionStatusEvent,
  type HistoryEntry,
  type YoutubeExtractRequest,
  type YoutubeRunRequest,
} from '../../shared/ipc'
import { appendHistory, getSettings } from '../services/settings.service'
import { resolveTools } from '../services/tools.service'
import { extractYoutubeJobs, runYoutubeConversion } from '../services/ytdlp.service'
import { resolveOutputPaths } from './outputResolver'
import { beginRun, emitConversionEvent, finishRun } from './runtime'

function buildHistoryEntry(params: {
  mode: 'youtube'
  outputDir: string
  summary: ConversionDoneEvent['summary']
  jobs: ConversionDoneEvent['jobs']
}): HistoryEntry {
  return {
    id: `run_${Date.now()}`,
    createdAt: new Date().toISOString(),
    mode: params.mode,
    outputDir: params.outputDir,
    summary: params.summary,
    jobs: params.jobs,
  }
}

export function registerDownloadHandlers(): void {
  ipcMain.handle(IPC.YOUTUBE_EXTRACT, async (_event, request: YoutubeExtractRequest) => {
    const settings = getSettings()
    const tools = resolveTools(settings)

    if (!tools.ytDlpPath) {
      throw new Error('yt-dlp binary could not be resolved.')
    }

    return await extractYoutubeJobs({
      ytDlpPath: tools.ytDlpPath,
      url: request.url,
      targetExtension: request.targetExtension,
    })
  })

  ipcMain.handle(IPC.YOUTUBE_START, async (event, request: YoutubeRunRequest) => {
    const settings = getSettings()
    const tools = resolveTools(settings)

    if (!tools.ytDlpPath) {
      throw new Error('yt-dlp binary could not be resolved.')
    }
    if (!tools.ffmpegPath) {
      throw new Error('ffmpeg binary could not be resolved.')
    }

    await fs.mkdir(request.outputDir, { recursive: true })

    const preflight = await resolveOutputPaths(
      event,
      request.jobs.map((job) => ({
        jobId: job.jobId,
        label: job.label,
        outputNameSource: `${job.title}${job.targetExtension}`,
        targetExtension: job.targetExtension,
      })),
      request.outputDir,
      request.conflictPolicy,
    )

    const controller = beginRun(request.runId)

    void (async () => {
      try {
        const sendStatus = (payload: Omit<ConversionStatusEvent, 'kind' | 'runId'>): void => {
          emitConversionEvent(event, {
            kind: 'status',
            runId: request.runId,
            ...payload,
          })
        }

        const sendLog = (message: string): void => {
          const payload: ConversionLogEvent = {
            kind: 'log',
            runId: request.runId,
            message,
          }
          emitConversionEvent(event, payload)
        }

        const result = await runYoutubeConversion({
          runId: request.runId,
          jobs: request.jobs,
          outputDir: request.outputDir,
          ytDlpPath: tools.ytDlpPath,
          ffmpegPath: tools.ffmpegPath,
          resolvedOutputs: preflight.outputs,
          signal: controller.signal,
          onStatus: sendStatus,
          onLog: sendLog,
        })

        result.summary.renamed = preflight.renamed
        result.summary.overwritten = preflight.overwritten
        result.summary.skipped_existing = preflight.skippedExisting

        const donePayload: ConversionDoneEvent = {
          kind: 'done',
          runId: request.runId,
          summary: result.summary,
          jobs: result.historyJobs,
          mode: 'youtube',
          outputDir: request.outputDir,
        }
        emitConversionEvent(event, donePayload)

        appendHistory(
          buildHistoryEntry({
            mode: 'youtube',
            outputDir: request.outputDir,
            summary: result.summary,
            jobs: result.historyJobs,
          }),
        )

        if (settings.open_folder_on_complete) {
          void shell.openPath(request.outputDir)
        }
      } catch (error) {
        const payload: ConversionLogEvent = {
          kind: 'log',
          runId: request.runId,
          message: error instanceof Error ? error.message : 'YouTube conversion failed unexpectedly.',
        }
        emitConversionEvent(event, payload)

        emitConversionEvent(event, {
          kind: 'done',
          runId: request.runId,
          summary: {
            converted: 0,
            converted_copy: 0,
            converted_fallback: 0,
            skipped: 0,
            failed: request.jobs.length,
            canceled: 0,
            renamed: 0,
            overwritten: 0,
            skipped_existing: 0,
          },
          jobs: [],
          mode: 'youtube',
          outputDir: request.outputDir,
        })
      } finally {
        finishRun(request.runId)
      }
    })()

    return { accepted: true as const }
  })
}
