import { BrowserWindow, ipcMain, shell } from 'electron'
import { IPC, type AppSettings } from '../../shared/ipc'
import { clearHistory, getHistory, getSettings, saveSettings } from '../services/settings.service'

export function registerSettingsHandlers(): void {
  ipcMain.handle(IPC.SETTINGS_GET, async () => {
    return getSettings()
  })

  ipcMain.handle(IPC.SETTINGS_SAVE, async (_event, patch: Partial<AppSettings>) => {
    return saveSettings(patch)
  })

  ipcMain.handle(IPC.HISTORY_GET, async () => {
    return getHistory()
  })

  ipcMain.handle(IPC.HISTORY_CLEAR, async () => {
    clearHistory()
  })

  ipcMain.handle(IPC.OPEN_PATH, async (_event, pathValue: string) => {
    if (!pathValue) {
      return false
    }

    const result = await shell.openPath(pathValue)
    return result.length === 0
  })

  ipcMain.handle(IPC.WINDOW_MINIMIZE, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    owner?.minimize()
  })

  ipcMain.handle(IPC.WINDOW_MAXIMIZE_TOGGLE, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    if (!owner) {
      return
    }

    if (owner.isMaximized()) {
      owner.unmaximize()
    } else {
      owner.maximize()
    }
  })

  ipcMain.handle(IPC.WINDOW_IS_MAXIMIZED, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    return owner?.isMaximized() ?? false
  })

  ipcMain.handle(IPC.WINDOW_CLOSE, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    owner?.close()
  })
}
