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
  CONVERSION_CANCEL: "conversion:cancel",
  OPEN_PATH: "app:open-path",
  WINDOW_MINIMIZE: "window:minimize",
  WINDOW_MAXIMIZE_TOGGLE: "window:maximize-toggle",
  WINDOW_IS_MAXIMIZED: "window:is-maximized",
  WINDOW_CLOSE: "window:close",
  CONVERSION_EVENT: "conversion:event"
};
const api = {
  getSettings: async () => await electron.ipcRenderer.invoke(IPC.SETTINGS_GET),
  saveSettings: async (patch) => await electron.ipcRenderer.invoke(IPC.SETTINGS_SAVE, patch),
  getHistory: async () => await electron.ipcRenderer.invoke(IPC.HISTORY_GET),
  clearHistory: async () => await electron.ipcRenderer.invoke(IPC.HISTORY_CLEAR),
  getToolsStatus: async () => await electron.ipcRenderer.invoke(IPC.TOOLS_STATUS),
  pickLocalFiles: async () => await electron.ipcRenderer.invoke(IPC.PICK_LOCAL_FILES),
  pickLocalFolder: async () => await electron.ipcRenderer.invoke(IPC.PICK_LOCAL_FOLDER),
  pickOutputFolder: async (initialPath) => await electron.ipcRenderer.invoke(IPC.PICK_OUTPUT_FOLDER, initialPath),
  loadPreview: async (request) => await electron.ipcRenderer.invoke(IPC.MEDIA_PREVIEW, request),
  extractYoutubeJobs: async (request) => await electron.ipcRenderer.invoke(IPC.YOUTUBE_EXTRACT, request),
  startLocalConversion: async (request) => await electron.ipcRenderer.invoke(IPC.LOCAL_START, request),
  startYoutubeConversion: async (request) => await electron.ipcRenderer.invoke(IPC.YOUTUBE_START, request),
  cancelConversion: async (runId) => await electron.ipcRenderer.invoke(IPC.CONVERSION_CANCEL, runId),
  openPath: async (pathValue) => await electron.ipcRenderer.invoke(IPC.OPEN_PATH, pathValue),
  minimizeWindow: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_MINIMIZE),
  toggleMaximizeWindow: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_MAXIMIZE_TOGGLE),
  isWindowMaximized: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_IS_MAXIMIZED),
  closeWindow: async () => await electron.ipcRenderer.invoke(IPC.WINDOW_CLOSE),
  onConversionEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    electron.ipcRenderer.on(IPC.CONVERSION_EVENT, listener);
    return () => {
      electron.ipcRenderer.off(IPC.CONVERSION_EVENT, listener);
    };
  }
};
electron.contextBridge.exposeInMainWorld("api", api);
