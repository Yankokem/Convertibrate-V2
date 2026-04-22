import { BrowserWindow, dialog, type IpcMainInvokeEvent, type MessageBoxOptions } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'

export interface OutputJob {
  jobId: string
  label: string
  outputNameSource: string
  targetExtension: '.mp3' | '.mp4'
}

export interface ResolvedOutputResult {
  outputs: Map<string, string>
  renamed: number
  overwritten: number
  skippedExisting: number
}

function toOutputPath(outputDir: string, labelOrName: string, extension: '.mp4' | '.mp3'): string {
  const stem = path.basename(labelOrName, path.extname(labelOrName))
  return path.join(outputDir, `${stem}${extension}`)
}

function autoRenamedOutput(outputDir: string, fileStem: string, extension: '.mp4' | '.mp3', reserved: Set<string>): string {
  let candidate = path.join(outputDir, `${fileStem}${extension}`)
  if (!existsSync(candidate) && !reserved.has(candidate)) {
    return candidate
  }

  let index = 1
  while (true) {
    candidate = path.join(outputDir, `${fileStem}_${index}${extension}`)
    if (!existsSync(candidate) && !reserved.has(candidate)) {
      return candidate
    }
    index += 1
  }
}

export async function resolveOutputPaths(
  event: IpcMainInvokeEvent,
  jobs: OutputJob[],
  outputDir: string,
  conflictPolicy: 'ask' | 'rename' | 'skip' | 'overwrite',
): Promise<ResolvedOutputResult> {
  const reserved = new Set<string>()
  const outputs = new Map<string, string>()

  let renamed = 0
  let overwritten = 0
  let skippedExisting = 0

  const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? undefined

  for (const job of jobs) {
    const initial = toOutputPath(outputDir, job.outputNameSource, job.targetExtension)
    if (!existsSync(initial) && !reserved.has(initial)) {
      outputs.set(job.jobId, initial)
      reserved.add(initial)
      continue
    }

    if (conflictPolicy === 'overwrite') {
      outputs.set(job.jobId, initial)
      reserved.add(initial)
      overwritten += 1
      continue
    }

    if (conflictPolicy === 'skip') {
      skippedExisting += 1
      continue
    }

    if (conflictPolicy === 'rename') {
      const renamedPath = autoRenamedOutput(
        outputDir,
        path.basename(job.outputNameSource, path.extname(job.outputNameSource)),
        job.targetExtension,
        reserved,
      )
      outputs.set(job.jobId, renamedPath)
      reserved.add(renamedPath)
      renamed += 1
      continue
    }

    const messageOptions: MessageBoxOptions = {
      type: 'question',
      title: 'Output Exists',
      message: `Output file exists for ${job.label}`,
      detail: 'Overwrite, auto-rename, or skip this file?',
      buttons: ['Overwrite', 'Auto-rename', 'Skip'],
      defaultId: 1,
      cancelId: 2,
      noLink: true,
    }

    const answer = ownerWindow
      ? await dialog.showMessageBox(ownerWindow, messageOptions)
      : await dialog.showMessageBox(messageOptions)

    if (answer.response === 0) {
      outputs.set(job.jobId, initial)
      reserved.add(initial)
      overwritten += 1
    } else if (answer.response === 1) {
      const renamedPath = autoRenamedOutput(
        outputDir,
        path.basename(job.outputNameSource, path.extname(job.outputNameSource)),
        job.targetExtension,
        reserved,
      )
      outputs.set(job.jobId, renamedPath)
      reserved.add(renamedPath)
      renamed += 1
    } else {
      skippedExisting += 1
    }
  }

  return {
    outputs,
    renamed,
    overwritten,
    skippedExisting,
  }
}
