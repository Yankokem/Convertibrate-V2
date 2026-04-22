import { ref } from 'vue'
import type { AppSettings } from '../shared/ipc'
import { useAppStore } from '../store/appStore'

export function useSettings() {
  const store = useAppStore()
  const loading = ref(false)
  const error = ref('')

  const hydrate = async (): Promise<void> => {
    loading.value = true
    error.value = ''

    try {
      const [settings, history, tools] = await Promise.all([
        window.api.getSettings(),
        window.api.getHistory(),
        window.api.getToolsStatus(),
      ])
      store.setSettings(settings)
      store.setHistory(history)
      store.setToolsStatus(tools)
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : 'Unable to load settings.'
      store.showToast(error.value, 'error')
    } finally {
      loading.value = false
    }
  }

  const savePatch = async (patch: Partial<AppSettings>): Promise<void> => {
    loading.value = true
    error.value = ''

    try {
      const next = await window.api.saveSettings(patch)
      store.setSettings(next)
      store.showToast('Settings saved.', 'success')
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : 'Unable to save settings.'
      store.showToast(error.value, 'error')
    } finally {
      loading.value = false
    }
  }

  const pickOutputFolder = async (field: 'output_dir' | 'youtube_output_dir'): Promise<void> => {
    const selected = await window.api.pickOutputFolder(store.settings[field])
    if (!selected) {
      return
    }

    await savePatch({ [field]: selected })
  }

  const refreshTools = async (): Promise<void> => {
    const tools = await window.api.getToolsStatus()
    store.setToolsStatus(tools)
  }

  const clearHistory = async (): Promise<void> => {
    await window.api.clearHistory()
    store.clearHistory()
    store.showToast('History cleared.', 'success')
  }

  return {
    loading,
    error,
    hydrate,
    savePatch,
    pickOutputFolder,
    refreshTools,
    clearHistory,
  }
}
