import { ipcMain, dialog, BrowserWindow, shell } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { OpenDialogOptions } from 'electron'
import {
  IPC,
  type ConversionDoneEvent,
  type ConversionLogEvent,
  type ConversionStatusEvent,
  type HistoryEntry,
  type LocalRunJobInput,
  type LocalRunRequest,
  type PreviewRequest,
  type ImageToPdfRequest,
  type WordToPdfRequest,
  type ImageConverterRequest,
} from '../../shared/ipc'
import { runLocalConversion, loadPreviewData } from '../services/ffmpeg.service'
import { appendHistory, getSettings } from '../services/settings.service'
import { getToolsStatus, resolveTools } from '../services/tools.service'
import { ACCEPTED_INPUT_EXTENSIONS } from '../services/validator.service'
import { runImageToPdf } from '../services/imageToPdf.service'
import { runWordToPdf } from '../services/wordToPdf.service'
import { runImageConverter } from '../services/imageConverter.service'
import { resolveOutputPaths } from './outputResolver'
import { beginRun, cancelRun, emitConversionEvent, finishRun } from './runtime'

async function collectMediaFiles(root: string): Promise<string[]> {
  const stack = [root]
  const files: string[] = []

  while (stack.length > 0) {
    const current = stack.pop()!
    const entries = await fs.readdir(current, { withFileTypes: true })

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(fullPath)
        continue
      }

      if (entry.isFile()) {
        const extension = path.extname(entry.name).toLowerCase()
        if (ACCEPTED_INPUT_EXTENSIONS.has(extension)) {
          files.push(fullPath)
        }
      }
    }
  }

  return files
}

function buildHistoryEntry(params: {
  mode: any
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

export function registerConversionHandlers(): void {
  ipcMain.handle(IPC.TOOLS_STATUS, async () => {
    return getToolsStatus(getSettings())
  })

  ipcMain.handle(IPC.PICK_LOCAL_FILES, async (event, filters?: Array<{ name: string; extensions: string[] }>) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const openOptions: OpenDialogOptions = {
      title: 'Select files',
      properties: ['openFile', 'multiSelections'],
      filters: filters || [
        {
          name: 'Video Files',
          extensions: ['avi', 'mov', 'mkv', 'mp4'],
        },
      ],
    }

    const selected = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, openOptions)
      : await dialog.showOpenDialog(openOptions)

    return selected.canceled ? [] : selected.filePaths
  })

  ipcMain.handle(IPC.PICK_LOCAL_FOLDER, async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const openOptions: OpenDialogOptions = {
      title: 'Select folder',
      properties: ['openDirectory'],
    }

    const selected = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, openOptions)
      : await dialog.showOpenDialog(openOptions)

    if (selected.canceled || selected.filePaths.length === 0) {
      return []
    }

    return await collectMediaFiles(selected.filePaths[0])
  })

  ipcMain.handle(IPC.PICK_OUTPUT_FOLDER, async (event, initialPath?: string) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const openOptions: OpenDialogOptions = {
      title: 'Select output folder',
      defaultPath: initialPath,
      properties: ['openDirectory', 'createDirectory'],
    }

    const selected = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, openOptions)
      : await dialog.showOpenDialog(openOptions)

    if (selected.canceled || selected.filePaths.length === 0) {
      return null
    }

    return selected.filePaths[0]
  })

  ipcMain.handle(IPC.MEDIA_PREVIEW, async (_event, request: PreviewRequest) => {
    const settings = getSettings()
    const tools = resolveTools(settings)
    if (!tools.ffmpegPath || !tools.ffprobePath) {
      return null
    }

    try {
      return await loadPreviewData(tools.ffmpegPath, tools.ffprobePath, request.mediaPath)
    } catch {
      return null
    }
  })

  ipcMain.handle(IPC.LOCAL_START, async (event, request: LocalRunRequest) => {
    const settings = getSettings()
    const tools = resolveTools(settings)

    if (!tools.ffmpegPath || !tools.ffprobePath) {
      throw new Error('FFmpeg or FFprobe binary could not be resolved.')
    }

    await fs.mkdir(request.outputDir, { recursive: true })

    const preflight = await resolveOutputPaths(
      event,
      request.jobs.map((job: LocalRunJobInput) => ({
        jobId: job.jobId,
        label: job.label,
        outputNameSource: job.inputPath,
        targetExtension: '.mp4',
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

        const result = await runLocalConversion({
          runId: request.runId,
          jobs: request.jobs,
          resolvedOutputs: preflight.outputs,
          ffmpegPath: tools.ffmpegPath,
          ffprobePath: tools.ffprobePath,
          allowLosslessFallback: request.allowLosslessFallback,
          profile: request.profile,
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
          mode: 'local',
          outputDir: request.outputDir,
        }
        emitConversionEvent(event, donePayload)

        appendHistory(
          buildHistoryEntry({
            mode: 'local',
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
          message: error instanceof Error ? error.message : 'Local conversion failed unexpectedly.',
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
          mode: 'local',
          outputDir: request.outputDir,
        })
      } finally {
        finishRun(request.runId)
      }
    })()

    return { accepted: true as const }
  })

  ipcMain.handle(IPC.IMAGE_TO_PDF_START, async (event, request: ImageToPdfRequest) => {
    const settings = getSettings()
    const tools = resolveTools(settings)
    if (!tools.ffmpegPath) {
      throw new Error('FFmpeg binary could not be resolved.')
    }

    await fs.mkdir(request.outputDir, { recursive: true })
    const controller = beginRun(request.runId)

    void (async () => {
      try {
        const sendStatus = (payload: Omit<ConversionStatusEvent, 'kind' | 'runId'>): void => {
          emitConversionEvent(event, { kind: 'status', runId: request.runId, ...payload })
        }
        const sendLog = (message: string): void => {
          emitConversionEvent(event, { kind: 'log', runId: request.runId, message })
        }

        const result = await runImageToPdf({
          ...request,
          ffmpegPath: tools.ffmpegPath,
          signal: controller.signal,
          onStatus: sendStatus,
          onLog: sendLog,
        })

        const donePayload: ConversionDoneEvent = {
          kind: 'done',
          runId: request.runId,
          summary: result.summary,
          jobs: result.historyJobs,
          mode: 'local',
          outputDir: request.outputDir,
        }
        emitConversionEvent(event, donePayload)
        
        appendHistory(
          buildHistoryEntry({
            mode: 'local',
            outputDir: request.outputDir,
            summary: result.summary,
            jobs: result.historyJobs,
          })
        )

        if (settings.open_folder_on_complete) {
          void shell.openPath(request.outputDir)
        }
      } catch (error: any) {
        emitConversionEvent(event, { kind: 'log', runId: request.runId, message: error.message })
      } finally {
        finishRun(request.runId)
      }
    })()

    return { accepted: true as const }
  })

  ipcMain.handle(IPC.WORD_TO_PDF_START, async (event, request: WordToPdfRequest) => {
    const settings = getSettings()
    await fs.mkdir(request.outputDir, { recursive: true })
    const controller = beginRun(request.runId)

    void (async () => {
      try {
        const sendStatus = (payload: Omit<ConversionStatusEvent, 'kind' | 'runId'>): void => {
          emitConversionEvent(event, { kind: 'status', runId: request.runId, ...payload })
        }
        const sendLog = (message: string): void => {
          emitConversionEvent(event, { kind: 'log', runId: request.runId, message })
        }

        const result = await runWordToPdf({
          ...request,
          signal: controller.signal,
          onStatus: sendStatus,
          onLog: sendLog,
        })

        const donePayload: ConversionDoneEvent = {
          kind: 'done',
          runId: request.runId,
          summary: result.summary,
          jobs: result.historyJobs,
          mode: 'local',
          outputDir: request.outputDir,
        }
        emitConversionEvent(event, donePayload)

        appendHistory(
          buildHistoryEntry({
            mode: 'local',
            outputDir: request.outputDir,
            summary: result.summary,
            jobs: result.historyJobs,
          })
        )

        if (settings.open_folder_on_complete) {
          void shell.openPath(request.outputDir)
        }
      } catch (error: any) {
        emitConversionEvent(event, { kind: 'log', runId: request.runId, message: error.message })
      } finally {
        finishRun(request.runId)
      }
    })()

    return { accepted: true as const }
  })

  ipcMain.handle(IPC.IMAGE_CONVERT_START, async (event, request: ImageConverterRequest) => {
    const settings = getSettings()
    const tools = resolveTools(settings)
    if (!tools.ffmpegPath) {
      throw new Error('FFmpeg binary could not be resolved.')
    }

    await fs.mkdir(request.outputDir, { recursive: true })
    const controller = beginRun(request.runId)

    void (async () => {
      try {
        const sendStatus = (payload: Omit<ConversionStatusEvent, 'kind' | 'runId'>): void => {
          emitConversionEvent(event, { kind: 'status', runId: request.runId, ...payload })
        }
        const sendLog = (message: string): void => {
          emitConversionEvent(event, { kind: 'log', runId: request.runId, message })
        }

        const result = await runImageConverter({
          ...request,
          ffmpegPath: tools.ffmpegPath,
          signal: controller.signal,
          onStatus: sendStatus,
          onLog: sendLog,
        })

        const donePayload: ConversionDoneEvent = {
          kind: 'done',
          runId: request.runId,
          summary: result.summary,
          jobs: result.historyJobs,
          mode: 'local',
          outputDir: request.outputDir,
        }
        emitConversionEvent(event, donePayload)

        appendHistory(
          buildHistoryEntry({
            mode: 'local',
            outputDir: request.outputDir,
            summary: result.summary,
            jobs: result.historyJobs,
          })
        )

        if (settings.open_folder_on_complete) {
          void shell.openPath(request.outputDir)
        }
      } catch (error: any) {
        emitConversionEvent(event, { kind: 'log', runId: request.runId, message: error.message })
      } finally {
        finishRun(request.runId)
      }
    })()

    return { accepted: true as const }
  })

  ipcMain.handle(IPC.CONVERSION_CANCEL, async (_event, runId: string) => {
    cancelRun(runId)
  })

  ipcMain.handle(IPC.WINDOW_SET_SIZE, async (event, width: number, height: number, resizable: boolean) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    if (ownerWindow) {
      ownerWindow.setResizable(resizable)
      ownerWindow.setMinimumSize(width, height)
      if (!resizable) {
        ownerWindow.setMaximumSize(width, height)
      } else {
        ownerWindow.setMaximumSize(9999, 9999)
      }
      ownerWindow.setSize(width, height)
      ownerWindow.center()
    }
  })
}
