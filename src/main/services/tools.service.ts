import { existsSync } from 'node:fs'
import type { AppSettings, ToolsStatus } from '../../shared/ipc'
import { resolveBinaryPath } from '../utils/pathResolver'

export interface ResolvedTools {
  ffmpegPath: string
  ffprobePath: string
  ytDlpPath: string
}

export function resolveTools(settings: AppSettings): ResolvedTools {
  return {
    ffmpegPath: resolveBinaryPath(settings.ffmpeg_path, 'ffmpeg'),
    ffprobePath: resolveBinaryPath(settings.ffprobe_path, 'ffprobe'),
    ytDlpPath: resolveBinaryPath('', 'yt-dlp'),
  }
}

export function getToolsStatus(settings: AppSettings): ToolsStatus {
  const resolved = resolveTools(settings)

  const issues: string[] = []
  if (!resolved.ffmpegPath || !existsSync(resolved.ffmpegPath)) {
    issues.push('ffmpeg binary not found')
  }
  if (!resolved.ffprobePath || !existsSync(resolved.ffprobePath)) {
    issues.push('ffprobe binary not found')
  }
  if (!resolved.ytDlpPath || !existsSync(resolved.ytDlpPath)) {
    issues.push('yt-dlp binary not found')
  }

  return {
    ffmpegReady: Boolean(resolved.ffmpegPath) && existsSync(resolved.ffmpegPath),
    ffprobeReady: Boolean(resolved.ffprobePath) && existsSync(resolved.ffprobePath),
    ytDlpReady: Boolean(resolved.ytDlpPath) && existsSync(resolved.ytDlpPath),
    ffmpegPath: resolved.ffmpegPath,
    ffprobePath: resolved.ffprobePath,
    ytDlpPath: resolved.ytDlpPath,
    issues,
  }
}
