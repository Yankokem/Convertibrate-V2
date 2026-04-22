import { registerConversionHandlers } from './ipc/conversionHandler'
import { registerDownloadHandlers } from './ipc/downloadHandler'
import { registerSettingsHandlers } from './ipc/settingsHandler'

let handlersRegistered = false

export function registerIpcHandlers(): void {
  if (handlersRegistered) {
    return
  }

  registerSettingsHandlers()
  registerConversionHandlers()
  registerDownloadHandlers()
  handlersRegistered = true
}
