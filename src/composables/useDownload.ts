import { ref } from 'vue'
import type { ConversionDoneEvent } from '../shared/ipc'
import { useAppStore } from '../store/appStore'
import { validateYoutubeUrl } from '../validation/urlValidator'

let unsubscribe: (() => void) | null = null

export function useDownload() {
  const store = useAppStore()
  const busy = ref(false)

  const ensureEventSubscription = (): void => {
    if (unsubscribe) {
      return
    }

    unsubscribe = window.api.onConversionEvent((event) => {
      if (event.kind === 'done') {
        store.applyDoneEventToQueue(event as ConversionDoneEvent)
      }
      store.applyConversionEvent(event)
    })
  }

  const addLocalFiles = async (): Promise<void> => {
    const files = await window.api.pickLocalFiles()
    const count = store.addLocalFiles(files)
    if (count > 0) {
      store.showToast(`Added ${count} local file(s).`, 'success')
    }
  }

  const addLocalFolder = async (): Promise<void> => {
    const files = await window.api.pickLocalFolder()
    const count = store.addLocalFiles(files)
    if (count > 0) {
      store.showToast(`Added ${count} file(s) from folder.`, 'success')
    }
  }

  const addYoutubeUrl = async (url: string): Promise<void> => {
    const error = validateYoutubeUrl(url)
    if (error) {
      store.showToast(error, 'error')
      return
    }

    const format = store.settings.youtube_format === 'MP3' ? '.mp3' : '.mp4'
    const jobs = await window.api.extractYoutubeJobs({
      url,
      targetExtension: format,
    })

    const count = store.addYoutubeJobs(jobs)
    if (count > 0) {
      store.showToast(`Added ${count} item(s).`, 'success')
    }
  }

  const startRun = async (): Promise<void> => {
    if (store.activeQueue.length === 0) {
      store.showToast('Add items to the queue first.', 'error')
      return
    }

    ensureEventSubscription()

    const runId = `run_${Date.now()}`
    store.prepareRun(runId, store.mode)
    busy.value = true

    try {
      if (store.mode === 'local') {
        await window.api.startLocalConversion(store.createLocalRunRequest(runId))
      } else {
        await window.api.startYoutubeConversion(store.createYoutubeRunRequest(runId))
      }
      store.showToast(`Run started (${store.mode}).`, 'info')
    } catch (caught) {
      store.showToast(caught instanceof Error ? caught.message : 'Unable to start run.', 'error')
      busy.value = false
      return
    }

    const stopWatcher = window.api.onConversionEvent((event) => {
      if (event.kind === 'done' && event.runId === runId) {
        busy.value = false
        stopWatcher()
      }
    })
  }

  const cancelRun = async (): Promise<void> => {
    if (!store.activeRunId) {
      return
    }

    await window.api.cancelConversion(store.activeRunId)
    store.showToast('Cancellation requested.', 'info')
    busy.value = false
  }

  return {
    busy,
    addLocalFiles,
    addLocalFolder,
    addYoutubeUrl,
    startRun,
    cancelRun,
    ensureEventSubscription,
  }
}
