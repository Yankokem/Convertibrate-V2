import { existsSync } from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import type { ConflictPolicy, JobStatus } from '../../shared/ipc'

interface ImageConverterContext {
  runId: string
  files: string[]
  outputDir: string
  targetFormat: 'JPEG' | 'PNG' | 'WEBP' | 'BMP'
  quality: number
  conflictPolicy: ConflictPolicy
  ffmpegPath: string
  signal: AbortSignal
  onStatus: (payload: {
    jobId: string
    status: JobStatus
    progress: number
    detail: string
    etaSeconds: number
    outputPath?: string
  }) => void
  onLog: (message: string) => void
}

async function runFfmpegImageTranscode(params: {
  ffmpegPath: string
  inputPath: string
  outputPath: string
  targetFormat: string
  quality: number
  signal: AbortSignal
}): Promise<{ ok: boolean; error: string }> {
  let codecArgs: string[] = []
  
  if (params.targetFormat === 'JPEG') {
    // ffmpeg jpeg scale: 1 (best) to 31 (worst)
    const scale = Math.max(1, Math.min(31, Math.round(1 + ((100 - params.quality) / 100) * 30)))
    codecArgs = ['-q:v', String(scale)]
  } else if (params.targetFormat === 'WEBP') {
    codecArgs = ['-quality', String(params.quality)]
  }

  const args = [
    '-hide_banner',
    '-v',
    'error',
    '-i',
    params.inputPath,
    ...codecArgs,
    '-y',
    params.outputPath,
  ]

  return await new Promise((resolve) => {
    const child = spawn(params.ffmpegPath, args, {
      windowsHide: true,
    })

    let errorOutput = ''
    child.stderr?.on('data', (chunk) => {
      errorOutput += chunk.toString()
    })

    const onAbort = () => {
      if (!child.killed) {
        child.kill()
      }
    }
    
    params.signal.addEventListener('abort', onAbort)

    child.once('close', (code) => {
      params.signal.removeEventListener('abort', onAbort)
      if (code === 0) {
        resolve({ ok: true, error: '' })
      } else {
        resolve({ ok: false, error: errorOutput.trim() || `ffmpeg exited with code ${code}` })
      }
    })

    child.once('error', (err) => {
      params.signal.removeEventListener('abort', onAbort)
      resolve({ ok: false, error: err.message })
    })
  })
}

export async function runImageConverter(context: ImageConverterContext) {
  const summary = {
    converted: 0,
    converted_copy: 0,
    converted_fallback: 0,
    skipped: 0,
    failed: 0,
    canceled: 0,
    renamed: 0,
    overwritten: 0,
    skipped_existing: 0,
  }

  const historyJobs: any[] = []

  context.onLog(`Starting Image Format Conversion. Format: ${context.targetFormat}, Quality: ${context.quality}`)

  const extMap: Record<string, string> = {
    JPEG: '.jpg',
    PNG: '.png',
    WEBP: '.webp',
    BMP: '.bmp',
  }

  const targetExt = extMap[context.targetFormat] ?? '.jpg'

  for (let i = 0; i < context.files.length; i++) {
    if (context.signal.aborted) {
      context.onLog('Image conversion run canceled by user.')
      break
    }

    const filePath = context.files[i]
    const jobId = `img_conv_${Date.now()}_${i}`

    context.onStatus({
      jobId,
      status: 'Converting',
      progress: 10,
      detail: 'Transcoding image...',
      etaSeconds: 0,
    })

    context.onLog(`Processing file ${i + 1}/${context.files.length}: ${path.basename(filePath)}`)

    const finalName = `${path.basename(filePath, path.extname(filePath))}${targetExt}`
    let outPath = path.join(context.outputDir, finalName)

    if (existsSync(outPath)) {
      if (context.conflictPolicy === 'skip') {
        context.onLog(`File already exists at ${outPath}. Skipping.`)
        summary.skipped += 1
        context.onStatus({
          jobId,
          status: 'Skipped',
          progress: 0,
          detail: 'Output file already exists',
          etaSeconds: 0,
        })
        continue
      } else if (context.conflictPolicy === 'rename') {
        let count = 1
        const dir = path.dirname(outPath)
        const extName = path.extname(outPath)
        const baseName = path.basename(outPath, extName)
        while (existsSync(outPath)) {
          outPath = path.join(dir, `${baseName} (${count})${extName}`)
          count++
        }
        summary.renamed += 1
      } else {
        summary.overwritten += 1
      }
    }

    try {
      const result = await runFfmpegImageTranscode({
        ffmpegPath: context.ffmpegPath,
        inputPath: filePath,
        outputPath: outPath,
        targetFormat: context.targetFormat,
        quality: context.quality,
        signal: context.signal,
      })

      if (!result.ok) {
        throw new Error(result.error)
      }

      summary.converted += 1
      historyJobs.push({
        jobId,
        label: path.basename(filePath),
        status: 'Done',
        outputPath: outPath,
      })

      context.onStatus({
        jobId,
        status: 'Done',
        progress: 100,
        detail: `Saved: ${path.basename(outPath)}`,
        etaSeconds: 0,
        outputPath: outPath,
      })

      context.onLog(`Transcoded image successfully: ${outPath}`)

    } catch (err: any) {
      summary.failed += 1
      historyJobs.push({
        jobId,
        label: path.basename(filePath),
        status: 'Failed',
        detail: err.message,
      })
      context.onStatus({
        jobId,
        status: 'Failed',
        progress: 0,
        detail: err.message,
        etaSeconds: 0,
      })
      context.onLog(`Failed transcoding ${path.basename(filePath)}: ${err.message}`)
    }
  }

  return {
    summary,
    historyJobs,
  }
}
