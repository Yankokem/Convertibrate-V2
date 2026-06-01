import { promises as fs } from 'node:fs'
import { existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { PDFDocument } from 'pdf-lib'
import type { ConflictPolicy, JobStatus } from '../../shared/ipc'

interface ImageToPdfContext {
  runId: string
  files: string[]
  outputDir: string
  pageSize: 'A4' | 'Letter' | 'Fit'
  orientation: 'Auto' | 'Portrait' | 'Landscape'
  merge: boolean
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

async function convertImageToPng(ffmpegPath: string, inputPath: string, outputPath: string): Promise<boolean> {
  return await new Promise((resolve) => {
    const child = spawn(ffmpegPath, ['-hide_banner', '-v', 'error', '-i', inputPath, '-y', outputPath], {
      windowsHide: true,
    })
    child.once('close', (code) => {
      resolve(code === 0)
    })
    child.once('error', () => {
      resolve(false)
    })
  })
}

export async function runImageToPdf(context: ImageToPdfContext) {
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
  const tempFiles: string[] = []

  try {
    context.onLog(`Starting Image to PDF conversion. Merge: ${context.merge}, PageSize: ${context.pageSize}`)

    if (context.merge) {
      // MERGE ALL IMAGES INTO ONE PDF
      const jobId = `img_pdf_merge_${Date.now()}`
      context.onStatus({
        jobId,
        status: 'Converting',
        progress: 0,
        detail: 'Assembling document...',
        etaSeconds: 0,
      })

      const pdfDoc = await PDFDocument.create()

      for (let i = 0; i < context.files.length; i++) {
        if (context.signal.aborted) {
          throw new Error('Canceled by user')
        }

        const filePath = context.files[i]
        context.onLog(`Processing image ${i + 1}/${context.files.length}: ${path.basename(filePath)}`)
        
        let targetPath = filePath
        const ext = path.extname(filePath).toLowerCase()

        // If it's WEBP, BMP, etc. transcode to PNG first using ffmpeg
        if (ext === '.webp' || ext === '.bmp' || ext === '.gif') {
          const tempPng = path.join(os.tmpdir(), `temp_conv_${Date.now()}_${i}.png`)
          const success = await convertImageToPng(context.ffmpegPath, filePath, tempPng)
          if (success && existsSync(tempPng)) {
            targetPath = tempPng
            tempFiles.push(tempPng)
          } else {
            context.onLog(`Warning: Failed to transcode ${path.basename(filePath)} using ffmpeg. Trying raw embed.`)
          }
        }

        try {
          const imageBytes = await fs.readFile(targetPath)
          const isPng = targetPath.toLowerCase().endsWith('.png')
          const image = isPng ? await pdfDoc.embedPng(imageBytes) : await pdfDoc.embedJpg(imageBytes)

          // Page Sizing logic
          let pageWidth = 595.28 // A4 defaults
          let pageHeight = 841.89

          if (context.pageSize === 'Letter') {
            pageWidth = 612
            pageHeight = 792
          } else if (context.pageSize === 'Fit') {
            pageWidth = image.width
            pageHeight = image.height
          }

          // Orientation logic
          let portrait = true
          if (context.orientation === 'Landscape') {
            portrait = false
          } else if (context.orientation === 'Auto') {
            portrait = image.height >= image.width
          }

          if (!portrait && context.pageSize !== 'Fit') {
            const temp = pageWidth
            pageWidth = pageHeight
            pageHeight = temp
          }

          const page = pdfDoc.addPage([pageWidth, pageHeight])

          // Scaling math
          const margin = context.pageSize === 'Fit' ? 0 : 20
          const fitWidth = pageWidth - margin * 2
          const fitHeight = pageHeight - margin * 2

          const imgRatio = image.width / image.height
          const fitRatio = fitWidth / fitHeight

          let drawWidth = fitWidth
          let drawHeight = fitHeight

          if (imgRatio > fitRatio) {
            drawHeight = fitWidth / imgRatio
          } else {
            drawWidth = fitHeight * imgRatio
          }

          const drawX = margin + (fitWidth - drawWidth) / 2
          const drawY = margin + (fitHeight - drawHeight) / 2

          page.drawImage(image, {
            x: drawX,
            y: drawY,
            width: drawWidth,
            height: drawHeight,
          })

          context.onStatus({
            jobId,
            status: 'Converting',
            progress: Math.round(((i + 1) / context.files.length) * 90),
            detail: `Added page ${i + 1}/${context.files.length}`,
            etaSeconds: 0,
          })
        } catch (err: any) {
          context.onLog(`Error embedding ${path.basename(filePath)}: ${err.message}`)
        }
      }

      // Save Merged PDF
      let finalName = 'Merged_Document.pdf'
      if (context.files.length > 0) {
        finalName = `${path.basename(context.files[0], path.extname(context.files[0]))}_merged.pdf`
      }
      
      let outPath = path.join(context.outputDir, finalName)

      // Conflict policy resolution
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
          return { summary, historyJobs }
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

      const pdfBytes = await pdfDoc.save()
      await fs.writeFile(outPath, pdfBytes)

      summary.converted += 1
      historyJobs.push({
        jobId,
        label: path.basename(outPath),
        status: 'Done',
        outputPath: outPath,
        detail: `Merged ${context.files.length} images`,
      })

      context.onStatus({
        jobId,
        status: 'Done',
        progress: 100,
        detail: `Saved: ${path.basename(outPath)}`,
        etaSeconds: 0,
        outputPath: outPath,
      })

      context.onLog(`Merged PDF successfully saved to: ${outPath}`)

    } else {
      // INDIVIDUAL PDFS FOR EACH IMAGE
      for (let i = 0; i < context.files.length; i++) {
        if (context.signal.aborted) {
          throw new Error('Canceled by user')
        }

        const filePath = context.files[i]
        const jobId = `img_pdf_indiv_${Date.now()}_${i}`

        context.onStatus({
          jobId,
          status: 'Converting',
          progress: 10,
          detail: 'Compiling PDF...',
          etaSeconds: 0,
        })

        try {
          let targetPath = filePath
          const ext = path.extname(filePath).toLowerCase()

          if (ext === '.webp' || ext === '.bmp' || ext === '.gif') {
            const tempPng = path.join(os.tmpdir(), `temp_conv_indiv_${Date.now()}_${i}.png`)
            const success = await convertImageToPng(context.ffmpegPath, filePath, tempPng)
            if (success && existsSync(tempPng)) {
              targetPath = tempPng
              tempFiles.push(tempPng)
            }
          }

          const pdfDoc = await PDFDocument.create()
          const imageBytes = await fs.readFile(targetPath)
          const isPng = targetPath.toLowerCase().endsWith('.png')
          const image = isPng ? await pdfDoc.embedPng(imageBytes) : await pdfDoc.embedJpg(imageBytes)

          let pageWidth = 595.28
          let pageHeight = 841.89

          if (context.pageSize === 'Letter') {
            pageWidth = 612
            pageHeight = 792
          } else if (context.pageSize === 'Fit') {
            pageWidth = image.width
            pageHeight = image.height
          }

          let portrait = true
          if (context.orientation === 'Landscape') {
            portrait = false
          } else if (context.orientation === 'Auto') {
            portrait = image.height >= image.width
          }

          if (!portrait && context.pageSize !== 'Fit') {
            const temp = pageWidth
            pageWidth = pageHeight
            pageHeight = temp
          }

          const page = pdfDoc.addPage([pageWidth, pageHeight])

          const margin = context.pageSize === 'Fit' ? 0 : 20
          const fitWidth = pageWidth - margin * 2
          const fitHeight = pageHeight - margin * 2

          const imgRatio = image.width / image.height
          const fitRatio = fitWidth / fitHeight

          let drawWidth = fitWidth
          let drawHeight = fitHeight

          if (imgRatio > fitRatio) {
            drawHeight = fitWidth / imgRatio
          } else {
            drawWidth = fitHeight * imgRatio
          }

          const drawX = margin + (fitWidth - drawWidth) / 2
          const drawY = margin + (fitHeight - drawHeight) / 2

          page.drawImage(image, {
            x: drawX,
            y: drawY,
            width: drawWidth,
            height: drawHeight,
          })

          const finalName = `${path.basename(filePath, path.extname(filePath))}.pdf`
          let outPath = path.join(context.outputDir, finalName)

          if (existsSync(outPath)) {
            if (context.conflictPolicy === 'skip') {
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

          const pdfBytes = await pdfDoc.save()
          await fs.writeFile(outPath, pdfBytes)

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

          context.onLog(`Converted image to PDF successfully: ${outPath}`)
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
          context.onLog(`Failed converting ${path.basename(filePath)}: ${err.message}`)
        }
      }
    }
  } catch (error: any) {
    context.onLog(`Image to PDF run failed: ${error.message}`)
  } finally {
    // CLEAN UP TEMP PNG TRANSCODED FILES
    for (const f of tempFiles) {
      try {
        if (existsSync(f)) {
          await fs.unlink(f)
        }
      } catch {}
    }
  }

  return {
    summary,
    historyJobs,
  }
}
