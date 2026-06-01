import { promises as fs } from 'node:fs'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { BrowserWindow } from 'electron'
import mammoth from 'mammoth'
import type { ConflictPolicy, JobStatus } from '../../shared/ipc'

interface WordToPdfContext {
  runId: string
  files: string[]
  outputDir: string
  margins: 'Normal' | 'Narrow' | 'None'
  conflictPolicy: ConflictPolicy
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

export async function runWordToPdf(context: WordToPdfContext) {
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

  context.onLog(`Starting Word to PDF conversion. Margins: ${context.margins}`)

  for (let i = 0; i < context.files.length; i++) {
    if (context.signal.aborted) {
      context.onLog('Word to PDF run canceled by user.')
      break
    }

    const filePath = context.files[i]
    const jobId = `word_pdf_${Date.now()}_${i}`

    context.onStatus({
      jobId,
      status: 'Converting',
      progress: 10,
      detail: 'Reading DOCX document...',
      etaSeconds: 0,
    })

    context.onLog(`Processing file ${i + 1}/${context.files.length}: ${path.basename(filePath)}`)

    let win: BrowserWindow | null = null

    try {
      // 1. Convert Word (.docx) to HTML using mammoth
      const result = await mammoth.convertToHtml({ path: filePath })
      if (!result.value) {
        throw new Error('Parsed HTML is empty. Document might be corrupted.')
      }

      context.onStatus({
        jobId,
        status: 'Converting',
        progress: 40,
        detail: 'Rendering offscreen pages...',
        etaSeconds: 0,
      })

      // Margin conversions
      const marginInch = context.margins === 'None' ? 0 : context.margins === 'Narrow' ? 0.5 : 1

      // 2. Wrap HTML in a clean print-friendly template
      const fullHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          @page {
            size: A4;
            margin: ${marginInch}in;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            font-size: 13px;
            line-height: 1.6;
            color: #333;
            margin: 0;
            padding: 0;
          }
          h1, h2, h3, h4, h5, h6 {
            color: #111;
            margin-top: 18px;
            margin-bottom: 8px;
            font-weight: 600;
            page-break-after: avoid;
          }
          h1 { font-size: 1.8em; border-bottom: 1px solid #eee; padding-bottom: 4px; }
          h2 { font-size: 1.4em; }
          h3 { font-size: 1.2em; }
          p { margin-top: 0; margin-bottom: 12px; }
          table { border-collapse: collapse; width: 100%; margin-bottom: 16px; page-break-inside: avoid; }
          th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
          th { background-color: #f7f7f7; font-weight: 600; }
          img { max-width: 100%; height: auto; display: block; margin: 10px 0; }
          blockquote { border-left: 3px solid #ccc; padding-left: 12px; margin: 0 0 12px 0; color: #555; font-style: italic; }
          pre, code { font-family: Consolas, Monaco, monospace; background-color: #f6f8fa; padding: 2px 4px; border-radius: 4px; font-size: 0.9em; }
          ul, ol { margin-top: 0; margin-bottom: 12px; padding-left: 20px; }
        </style>
      </head>
      <body>
        ${result.value}
      </body>
      </html>
      `

      // 3. Create a hidden, sandboxed offscreen BrowserWindow
      win = new BrowserWindow({
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      })

      // 4. Load the page data
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullHtml)}`)

      if (context.signal.aborted) {
        throw new Error('Canceled by user')
      }

      context.onStatus({
        jobId,
        status: 'Converting',
        progress: 70,
        detail: 'Exporting PDF bytes...',
        etaSeconds: 0,
      })

      // 5. Invoke Chromium native PDF print
      const pdfBuffer = await win.webContents.printToPDF({
        printBackground: true,
        margins: {
          marginType: 'custom',
          top: marginInch,
          bottom: marginInch,
          left: marginInch,
          right: marginInch,
        },
        pageSize: 'A4',
      })

      // Final Path with Conflict resolution
      const finalName = `${path.basename(filePath, path.extname(filePath))}.pdf`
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

      // Write final file
      await fs.writeFile(outPath, pdfBuffer)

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

      context.onLog(`Converted Word document to PDF successfully: ${outPath}`)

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
      context.onLog(`Failed converting DOCX ${path.basename(filePath)}: ${err.message}`)
    } finally {
      if (win) {
        win.close()
      }
    }
  }

  return {
    summary,
    historyJobs,
  }
}
