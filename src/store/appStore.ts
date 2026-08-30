import { defineStore } from 'pinia'
import {
  DEFAULT_SETTINGS,
  type AppMode,
  type AppSettings,
  type ConversionDoneEvent,
  type ConversionEvent,
  type HistoryEntry,
  type QueueItemState,
  type TargetExtension,
  type ToolsStatus,
  type YoutubeExtractedJob,
  type SpotifyExtractedJob,
} from '../shared/ipc'

function makeJobId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function createLocalQueueItem(filePath: string): QueueItemState {
  const parts = filePath.split(/[/\\]/)
  const fileName = parts.at(-1) ?? filePath
  return {
    jobId: makeJobId('local'),
    label: fileName,
    inputPath: filePath,
    targetExtension: '.mp4',
    status: 'Queued',
    progress: 0,
    detail: '',
  }
}

function summarizeQueueItems(queue: QueueItemState[]): {
  done: number
  skipped: number
  failed: number
  canceled: number
} {
  return {
    done: queue.filter((item) => item.status === 'Done').length,
    skipped: queue.filter((item) => item.status === 'Skipped').length,
    failed: queue.filter((item) => item.status === 'Failed').length,
    canceled: queue.filter((item) => item.status === 'Canceled').length,
  }
}

function queueProgress(queue: QueueItemState[]): number {
  if (queue.length === 0) {
    return 0
  }

  const total = queue.reduce((acc, item) => acc + item.progress, 0)
  return total / queue.length
}

export const useAppStore = defineStore('app', {
  state: () => ({
    mode: 'local' as AppMode,
    settings: { ...DEFAULT_SETTINGS } as AppSettings,
    history: [] as HistoryEntry[],
    localQueue: [] as QueueItemState[],
    youtubeQueue: [] as QueueItemState[],
    spotifyQueue: [] as QueueItemState[],
    tools: null as ToolsStatus | null,
    activeRunId: null as string | null,
    activeRunMode: null as AppMode | null,
    localSelectedJobId: '' as string,
    youtubeSelectedJobId: '' as string,
    spotifySelectedJobId: '' as string,
    toastMessage: '',
    toastKind: 'info' as 'success' | 'error' | 'info',
  }),
  getters: {
    activeQueue: (state) => {
      if (state.mode === 'local') return state.localQueue
      if (state.mode === 'youtube') return state.youtubeQueue
      return state.spotifyQueue
    },
    queuedCount: (state) => {
      const queue = state.mode === 'local' ? state.localQueue : (state.mode === 'youtube' ? state.youtubeQueue : state.spotifyQueue)
      return queue.filter((item) => item.status === 'Queued').length
    },
    summaryText: (state) => {
      const queue = state.mode === 'local' ? state.localQueue : (state.mode === 'youtube' ? state.youtubeQueue : state.spotifyQueue)
      const summary = summarizeQueueItems(queue)
      return `Total: ${queue.length} | Done: ${summary.done} | Skipped: ${summary.skipped} | Failed: ${summary.failed} | Canceled: ${summary.canceled}`
    },
    batchProgress: (state) => queueProgress(state.mode === 'local' ? state.localQueue : (state.mode === 'youtube' ? state.youtubeQueue : state.spotifyQueue)),
    selectedJobId: (state) => {
      if (state.mode === 'local') return state.localSelectedJobId
      if (state.mode === 'youtube') return state.youtubeSelectedJobId
      return state.spotifySelectedJobId
    },
    selectedItem: (state) => {
      const queue = state.mode === 'local' ? state.localQueue : (state.mode === 'youtube' ? state.youtubeQueue : state.spotifyQueue)
      const selectedJobId = state.mode === 'local' ? state.localSelectedJobId : (state.mode === 'youtube' ? state.youtubeSelectedJobId : state.spotifySelectedJobId)
      return queue.find((item) => item.jobId === selectedJobId) ?? null
    },
  },
  actions: {
    setMode(mode: AppMode) {
      this.mode = mode
      this.settings.last_mode = mode
    },
    setSettings(settings: AppSettings) {
      this.settings = settings
    },
    setToolsStatus(status: ToolsStatus) {
      this.tools = status
    },
    setHistory(history: HistoryEntry[]) {
      this.history = history
    },
    clearHistory() {
      this.history = []
    },
    showToast(message: string, kind: 'success' | 'error' | 'info' = 'info') {
      this.toastMessage = message
      this.toastKind = kind
    },
    clearToast() {
      this.toastMessage = ''
    },
    clearQueue(mode?: AppMode) {
      const targetMode = mode ?? this.mode
      if (targetMode === 'local') {
        this.localQueue = []
        this.localSelectedJobId = ''
      } else if (targetMode === 'youtube') {
        this.youtubeQueue = []
        this.youtubeSelectedJobId = ''
      } else {
        this.spotifyQueue = []
        this.spotifySelectedJobId = ''
      }
    },
    selectQueueItem(jobId: string, mode?: AppMode) {
      const targetMode = mode ?? this.mode
      if (targetMode === 'local') {
        this.localSelectedJobId = jobId
      } else if (targetMode === 'youtube') {
        this.youtubeSelectedJobId = jobId
      } else {
        this.spotifySelectedJobId = jobId
      }
    },
    removeQueueJob(jobId: string, mode?: AppMode) {
      const targetMode = mode ?? this.mode
      if (targetMode === 'local') {
        this.localQueue = this.localQueue.filter((item) => item.jobId !== jobId)
        if (this.localSelectedJobId === jobId) {
          this.localSelectedJobId = ''
        }
        return
      } else if (targetMode === 'youtube') {
        this.youtubeQueue = this.youtubeQueue.filter((item) => item.jobId !== jobId)
        if (this.youtubeSelectedJobId === jobId) {
          this.youtubeSelectedJobId = ''
        }
        return
      }

      this.spotifyQueue = this.spotifyQueue.filter((item) => item.jobId !== jobId)
      if (this.spotifySelectedJobId === jobId) {
        this.spotifySelectedJobId = ''
      }
    },
    moveQueueItemUp(jobId: string, mode?: AppMode) {
      const targetMode = mode ?? this.mode
      const queue = targetMode === 'local' ? this.localQueue : (targetMode === 'youtube' ? this.youtubeQueue : this.spotifyQueue)
      const index = queue.findIndex((item) => item.jobId === jobId)
      if (index <= 0) {
        return
      }

      const copy = [...queue]
      const [item] = copy.splice(index, 1)
      copy.splice(index - 1, 0, item)
      if (targetMode === 'local') {
        this.localQueue = copy
      } else if (targetMode === 'youtube') {
        this.youtubeQueue = copy
      } else {
        this.spotifyQueue = copy
      }
    },
    moveQueueItemDown(jobId: string, mode?: AppMode) {
      const targetMode = mode ?? this.mode
      const queue = targetMode === 'local' ? this.localQueue : (targetMode === 'youtube' ? this.youtubeQueue : this.spotifyQueue)
      const index = queue.findIndex((item) => item.jobId === jobId)
      if (index < 0 || index >= queue.length - 1) {
        return
      }

      const copy = [...queue]
      const [item] = copy.splice(index, 1)
      copy.splice(index + 1, 0, item)
      if (targetMode === 'local') {
        this.localQueue = copy
      } else if (targetMode === 'youtube') {
        this.youtubeQueue = copy
      } else {
        this.spotifyQueue = copy
      }
    },
    addLocalFiles(paths: string[]) {
      const existing = new Set(this.localQueue.map((item) => item.inputPath).filter(Boolean) as string[])
      const additions = paths.filter((filePath) => !existing.has(filePath)).map(createLocalQueueItem)
      this.localQueue.push(...additions)
      if (additions.length > 0) {
        this.localSelectedJobId = additions[0].jobId
      }
      return additions.length
    },
    addYoutubeJobs(jobs: YoutubeExtractedJob[]) {
      const existing = new Set(
        this.youtubeQueue
          .filter((item) => item.sourceUrl)
          .map((item) => `${item.sourceUrl}|${item.targetExtension}`),
      )

      const additions: QueueItemState[] = []
      for (const job of jobs) {
        const key = `${job.sourceUrl}|${job.targetExtension}`
        if (existing.has(key)) {
          continue
        }

        additions.push({
          jobId: job.jobId || makeJobId('yt'),
          label: job.label,
          sourceUrl: job.sourceUrl,
          targetExtension: job.targetExtension,
          status: 'Queued',
          progress: 0,
          detail: '',
        })
        existing.add(key)
      }

      this.youtubeQueue.push(...additions)
      if (additions.length > 0) {
        this.youtubeSelectedJobId = additions[0].jobId
      }
      return additions.length
    },
    addSpotifyJobs(jobs: SpotifyExtractedJob[]) {
      const existing = new Set(
        this.spotifyQueue
          .filter((item) => item.sourceUrl)
          .map((item) => `${item.sourceUrl}`),
      )

      const additions: QueueItemState[] = []
      for (const job of jobs) {
        if (existing.has(job.sourceUrl)) {
          continue
        }

        additions.push({
          jobId: job.jobId || makeJobId('sp'),
          label: job.label,
          sourceUrl: job.sourceUrl,
          targetExtension: '.mp3' as TargetExtension,
          status: 'Queued',
          progress: 0,
          detail: '',
          title: job.title,
          artist: job.artist,
          album: job.album,
          coverUrl: job.coverUrl,
        })
        existing.add(job.sourceUrl)
      }

      this.spotifyQueue.push(...additions)
      if (additions.length > 0) {
        this.spotifySelectedJobId = additions[0].jobId
      }
      return additions.length
    },
    setYoutubeFormat(format: 'MP3' | 'MP4') {
      this.settings.youtube_format = format
      const ext: TargetExtension = format === 'MP3' ? '.mp3' : '.mp4'
      this.youtubeQueue = this.youtubeQueue.map((item) => {
        if (!item.sourceUrl) {
          return item
        }
        return {
          ...item,
          targetExtension: ext,
          label: `${item.label.replace(/\s\[[^\]]+\]$/, '')} [${format}]`,
        }
      })
    },
    prepareRun(runId: string, mode?: AppMode) {
      const targetMode = mode ?? this.mode
      this.activeRunId = runId
      this.activeRunMode = targetMode

      const sourceQueue = targetMode === 'local' ? this.localQueue : (targetMode === 'youtube' ? this.youtubeQueue : this.spotifyQueue)
      const resetQueue = sourceQueue.map((item) => ({
        ...item,
        status: 'Queued' as const,
        progress: 0,
        detail: '',
        outputPath: undefined,
      }))

      if (targetMode === 'local') {
        this.localQueue = resetQueue
      } else if (targetMode === 'youtube') {
        this.youtubeQueue = resetQueue
      } else {
        this.spotifyQueue = resetQueue
      }
    },
    applyConversionEvent(event: ConversionEvent) {
      if (event.kind === 'log') {
        return
      }

      if (event.kind === 'status') {
        const mode = this.activeRunMode ?? this.mode
        const sourceQueue = mode === 'local' ? this.localQueue : (mode === 'youtube' ? this.youtubeQueue : this.spotifyQueue)
        const updatedQueue = sourceQueue.map((item) =>
          item.jobId === event.jobId
            ? {
                ...item,
                status: event.status,
                progress: event.progress,
                detail: event.detail,
                outputPath: event.outputPath ?? item.outputPath,
              }
            : item,
        )

        if (mode === 'local') {
          this.localQueue = updatedQueue
        } else if (mode === 'youtube') {
          this.youtubeQueue = updatedQueue
        } else {
          this.spotifyQueue = updatedQueue
        }
        return
      }

      this.activeRunId = null
      this.activeRunMode = null
      this.history = [
        {
          id: `run_${Date.now()}`,
          createdAt: new Date().toISOString(),
          mode: event.mode,
          outputDir: event.outputDir,
          summary: event.summary,
          jobs: event.jobs,
        },
        ...this.history,
      ].slice(0, 200)
    },
    createLocalRunRequest(runId: string) {
      return {
        runId,
        outputDir: this.settings.output_dir,
        allowLosslessFallback: this.settings.allow_lossless_fallback,
        conflictPolicy: this.settings.conflict_policy,
        profile: this.settings.profile,
        jobs: this.localQueue
          .filter((item) => item.inputPath)
          .map((item) => ({
            jobId: item.jobId,
            inputPath: item.inputPath!,
            label: item.label,
            targetExtension: '.mp4' as const,
          })),
      }
    },
    createYoutubeRunRequest(runId: string) {
      return {
        runId,
        outputDir: this.settings.youtube_output_dir,
        conflictPolicy: this.settings.conflict_policy,
        jobs: this.youtubeQueue
          .filter((item) => item.sourceUrl)
          .map((item) => ({
            jobId: item.jobId,
            sourceUrl: item.sourceUrl!,
            title: item.label.replace(/\s\[[^\]]+\]$/, ''),
            label: item.label,
            targetExtension: item.targetExtension,
          })),
      }
    },
    createSpotifyRunRequest(runId: string) {
      return {
        runId,
        outputDir: this.settings.youtube_output_dir || this.settings.output_dir,
        conflictPolicy: this.settings.conflict_policy,
        jobs: this.spotifyQueue
          .filter((item) => item.sourceUrl)
          .map((item) => ({
            jobId: item.jobId,
            sourceUrl: item.sourceUrl!,
            title: item.title || item.label.replace(/\s\[[^\]]+\]$/, ''),
            artist: item.artist || '',
            album: item.album || '',
            coverUrl: item.coverUrl || '',
            targetExtension: '.mp3' as const,
            label: item.label,
          })),
      }
    },
    applyDoneEventToQueue(event: ConversionDoneEvent) {
      const statusByJob = new Map(event.jobs.map((job) => [job.jobId, job]))
      const sourceQueue = event.mode === 'local' ? this.localQueue : (event.mode === 'youtube' ? this.youtubeQueue : this.spotifyQueue)
      const updatedQueue = sourceQueue.map((item) => {
        const done = statusByJob.get(item.jobId)
        if (!done) {
          return item
        }

        return {
          ...item,
          status: done.status,
          progress: done.status === 'Done' ? 100 : item.progress,
          outputPath: done.outputPath ?? item.outputPath,
          detail: done.detail ?? item.detail,
        }
      })

      if (event.mode === 'local') {
        this.localQueue = updatedQueue
      } else if (event.mode === 'youtube') {
        this.youtubeQueue = updatedQueue
      } else {
        this.spotifyQueue = updatedQueue
      }
    },
  },
})
