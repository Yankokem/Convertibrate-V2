import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type ConversionEvent, type ConvertibrateApi } from '../shared/ipc'

const api: ConvertibrateApi = {
  getSettings: async () => await ipcRenderer.invoke(IPC.SETTINGS_GET),
  saveSettings: async (patch) => await ipcRenderer.invoke(IPC.SETTINGS_SAVE, patch),
  getHistory: async () => await ipcRenderer.invoke(IPC.HISTORY_GET),
  clearHistory: async () => await ipcRenderer.invoke(IPC.HISTORY_CLEAR),
  getToolsStatus: async () => await ipcRenderer.invoke(IPC.TOOLS_STATUS),
  pickLocalFiles: async (filters?: Array<{ name: string; extensions: string[] }>) => await ipcRenderer.invoke(IPC.PICK_LOCAL_FILES, filters),
  pickLocalFolder: async () => await ipcRenderer.invoke(IPC.PICK_LOCAL_FOLDER),
  pickOutputFolder: async (initialPath) => await ipcRenderer.invoke(IPC.PICK_OUTPUT_FOLDER, initialPath),
  loadPreview: async (request) => await ipcRenderer.invoke(IPC.MEDIA_PREVIEW, request),
  extractYoutubeJobs: async (request) => await ipcRenderer.invoke(IPC.YOUTUBE_EXTRACT, request),
  extractSpotifyJobs: async (request) => await ipcRenderer.invoke(IPC.SPOTIFY_EXTRACT, request),
  startLocalConversion: async (request) => await ipcRenderer.invoke(IPC.LOCAL_START, request),
  startYoutubeConversion: async (request) => await ipcRenderer.invoke(IPC.YOUTUBE_START, request),
  startSpotifyConversion: async (request) => await ipcRenderer.invoke(IPC.SPOTIFY_START, request),
  startImageToPdfConversion: async (request) => await ipcRenderer.invoke(IPC.IMAGE_TO_PDF_START, request),
  startWordToPdfConversion: async (request) => await ipcRenderer.invoke(IPC.WORD_TO_PDF_START, request),
  startImageConversion: async (request) => await ipcRenderer.invoke(IPC.IMAGE_CONVERT_START, request),
  cancelConversion: async (runId) => await ipcRenderer.invoke(IPC.CONVERSION_CANCEL, runId),
  openPath: async (pathValue) => await ipcRenderer.invoke(IPC.OPEN_PATH, pathValue),
  minimizeWindow: async () => await ipcRenderer.invoke(IPC.WINDOW_MINIMIZE),
  toggleMaximizeWindow: async () => await ipcRenderer.invoke(IPC.WINDOW_MAXIMIZE_TOGGLE),
  isWindowMaximized: async () => await ipcRenderer.invoke(IPC.WINDOW_IS_MAXIMIZED),
  closeWindow: async () => await ipcRenderer.invoke(IPC.WINDOW_CLOSE),
  setWindowSize: async (width, height, resizable) => await ipcRenderer.invoke(IPC.WINDOW_SET_SIZE, width, height, resizable),
  onConversionEvent: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ConversionEvent) => callback(payload)
    ipcRenderer.on(IPC.CONVERSION_EVENT, listener)
    return () => {
      ipcRenderer.off(IPC.CONVERSION_EVENT, listener)
    }
  },
}

contextBridge.exposeInMainWorld('api', api)
