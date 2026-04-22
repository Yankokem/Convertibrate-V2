import type { IpcMainInvokeEvent } from 'electron'
import { IPC, type ConversionEvent } from '../../shared/ipc'

const activeRuns = new Map<string, AbortController>()

export function beginRun(runId: string): AbortController {
  if (activeRuns.has(runId)) {
    throw new Error(`Run ${runId} is already active.`)
  }

  const controller = new AbortController()
  activeRuns.set(runId, controller)
  return controller
}

export function cancelRun(runId: string): void {
  const controller = activeRuns.get(runId)
  if (!controller) {
    return
  }

  controller.abort()
  activeRuns.delete(runId)
}

export function finishRun(runId: string): void {
  activeRuns.delete(runId)
}

export function emitConversionEvent(event: IpcMainInvokeEvent, payload: ConversionEvent): void {
  event.sender.send(IPC.CONVERSION_EVENT, payload)
}
