"use strict";
const electron = require("electron");
const IPC = {
  SETTINGS_GET: "settings:get",
  SETTINGS_SAVE: "settings:save",
  HISTORY_GET: "history:get",
  HISTORY_CLEAR: "history:clear",
  TOOLS_STATUS: "tools:status",
  PICK_LOCAL_FILES: "dialog:pick-local-files",
  PICK_LOCAL_FOLDER: "dialog:pick-local-folder",
  PICK_OUTPUT_FOLDER: "dialog:pick-output-folder",
  MEDIA_PREVIEW: "media:preview",
  YOUTUBE_EXTRACT: "youtube:extract-jobs",
  LOCAL_START: "conversion:local:start",
  YOUTUBE_START: "conversion:youtube:start",
  SPOTIFY_EXTRACT: "spotify:extract-jobs",
  SPOTIFY_START: "conversion:spotify:start",
  IMAGE_TO_PDF_START: "conversion:image-to-pdf:start",
  WORD_TO_PDF_START: "conversion:word-to-pdf:start",
  IMAGE_CONVERT_START: "conversion:image-convert:start",
  CONVERSION_CANCEL: "conversion:cancel",
  OPEN_PATH: "app:open-path",
  WINDOW_MINIMIZE: "window:minimize",
  WINDOW_MAXIMIZE_TOGGLE: "window:maximize-toggle",
  WINDOW_IS_MAXIMIZED: "window:is-maximized",
  WINDOW_CLOSE: "window:close",
  WINDOW_SET_SIZE: "window:set-size",
  CONVERSION_EVENT: "conversion:event"
};
const api = {
  getSettings: async () => await electron.ipcRenderer.invoke(IPC.SETTINGS_GET),
  saveSettings: async (patch) => await electron.ipcRenderer.invoke(IPC.SETTINGS_SAVE, patch),
  getHistory: async () => await electron.ipcRenderer.invoke(IPC.HISTORY_GET),
  clearHistory: async () => await electron.ipcRenderer.invoke(IPC.HISTORY_CLEAR),
  getToolsStatus: async () => await electron.ipcRenderer.invoke(IPC.TOOLS_STATUS),
  pickLocalFiles: async (filters) => await electron.ipcRenderer.invoke(IPC.PICK_LOCAL_FILES, filters),
  pickLocalFolder: async () => await electron.ipcRenderer.invoke(IPC.PICK_LOCAL_FOLDER),
  pickOutputFolder: async (initialPath) => await electron.ipcRenderer.invoke(IPC.PICK_OUTPUT_FOLDER, initialPath),
  loadPreview: async (request) => await electron.ipcRenderer.invoke(IPC.MEDIA_PREVIEW, request),
  extractYoutubeJobs: async (request) => await electron.ipcRenderer.invoke(IPC.YOUTUBE_EXTRACT, request),
  extractSpotifyJobs: async (request) => await electron.ipcRenderer.invoke(IPC.SPOTIFY_EXTRACT, request),
  startLocalConversion: async (request) => await electron.ipcRenderer.invoke(IPC.LOCAL_START, request),
  startYoutubeConversion: async (request) => await electron.ipcRenderer.invoke(IPC.YOUTUBE_START, request),
  startSpotifyConversion: async (request) => await electron.ipcRenderer.invoke(IPC.SPOTIFY_START, request),
  startImageToPdfConversion: async (request) => await electron.ipcRenderer.invoke(IPC.IMAGE_TO_PDF_START, request),
  startWordToPdfConversion: async (request) => await electron.ipcRenderer.invoke(IPC.WORD_TO_PDF_START, request),
  startImageConversion: async (request) => await electron.ipcRenderer.invoke(IPC.IMAGE_CONVERT_START, request),
  cancelConversion: async (runId) => await electron.ipcRenderer.invoke(IPC.CONVERSION_CANCEL, runId),
  openPath: async (pathValue) => await electron.ipcRenderer.invoke(IPC.OPEN_PATH, pathValue),
  minimizeWindow: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_MINIMIZE),
  toggleMaximizeWindow: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_MAXIMIZE_TOGGLE),
  isWindowMaximized: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_IS_MAXIMIZED),
  closeWindow: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_CLOSE),
  setWindowSize: async (width, height, resizable) => await electron.ipcRenderer.invoke(IPC.WINDOW_SET_SIZE, width, height, resizable),
  onConversionEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    electron.ipcRenderer.on(IPC.CONVERSION_EVENT, listener);
    return () => {
      electron.ipcRenderer.off(IPC.CONVERSION_EVENT, listener);
    };
  }
};
electron.contextBridge.exposeInMainWorld("api", api);
