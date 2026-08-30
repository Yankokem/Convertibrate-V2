import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { app } from 'electron'
import os from 'node:os'
import path from 'node:path'
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type HistoryEntry,
} from '../../shared/ipc'
import { ensureConfigDir, resolveHistoryFilePath, resolveSettingsFilePath } from '../utils/pathResolver'
import { resolveTools } from './tools.service'
import { normalizeSettings } from './validator.service'

function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!existsSync(filePath)) {
    return fallback
  }

  try {
    const raw = readFileSync(filePath, 'utf-8')
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJsonFile(filePath: string, payload: unknown): void {
  ensureConfigDir()
  writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8')
}

export function getSettings(): AppSettings {
  const settingsPath = resolveSettingsFilePath()
  const loaded = readJsonFile<Partial<AppSettings>>(settingsPath, DEFAULT_SETTINGS)
  const normalized = normalizeSettings(loaded)

  let defaultOutputDir = ''
  try {
    defaultOutputDir = path.join(app.getPath('downloads'), 'Convertibrate')
  } catch {
    defaultOutputDir = path.join(os.homedir(), 'Downloads', 'Convertibrate')
  }

  if (!normalized.output_dir) {
    normalized.output_dir = defaultOutputDir
  }
  if (!normalized.youtube_output_dir) {
    normalized.youtube_output_dir = defaultOutputDir
  }

  const resolved = resolveTools(normalized)

  if (!normalized.ffmpeg_path && resolved.ffmpegPath) {
    normalized.ffmpeg_path = resolved.ffmpegPath
  }

  if (!normalized.ffprobe_path && resolved.ffprobePath) {
    normalized.ffprobe_path = resolved.ffprobePath
  }

  if (
    !existsSync(settingsPath)
    || loaded.ffmpeg_path !== normalized.ffmpeg_path
    || loaded.ffprobe_path !== normalized.ffprobe_path
    || loaded.output_dir !== normalized.output_dir
    || loaded.youtube_output_dir !== normalized.youtube_output_dir
  ) {
    writeJsonFile(settingsPath, normalized)
  }

  return normalized
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const current = getSettings()
  const merged = normalizeSettings({ ...current, ...patch })
  writeJsonFile(resolveSettingsFilePath(), merged)
  return merged
}

export function getHistory(): HistoryEntry[] {
  const history = readJsonFile<HistoryEntry[]>(resolveHistoryFilePath(), [])
  return Array.isArray(history) ? history : []
}

export function appendHistory(entry: HistoryEntry): HistoryEntry[] {
  const history = getHistory()
  const next = [entry, ...history].slice(0, 200)
  writeJsonFile(resolveHistoryFilePath(), next)
  return next
}

export function clearHistory(): void {
  writeJsonFile(resolveHistoryFilePath(), [])
}
