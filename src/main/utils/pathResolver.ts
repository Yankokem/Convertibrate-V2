import { app } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const moduleDir = path.dirname(fileURLToPath(import.meta.url))

const WINDOWS = process.platform === 'win32'

function executableName(binaryName: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): string {
  return WINDOWS ? `${binaryName}.exe` : binaryName
}

export function resolveAppRoot(): string {
  if (process.env.APP_ROOT) {
    return process.env.APP_ROOT
  }

  return path.resolve(moduleDir, '../../..')
}

export function resolveConfigDir(): string {
  const baseDir = app.isPackaged ? app.getPath('userData') : resolveAppRoot()
  return path.join(baseDir, 'config')
}

export function ensureConfigDir(): string {
  const configDir = resolveConfigDir()
  if (!existsSync(configDir)) {
    mkdirSync(configDir, { recursive: true })
  }
  return configDir
}

export function resolveSettingsFilePath(): string {
  return path.join(ensureConfigDir(), 'settings.json')
}

export function resolveHistoryFilePath(): string {
  return path.join(ensureConfigDir(), 'history.json')
}

function resolveBundledPath(binaryName: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): string {
  const fileName = executableName(binaryName)
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'bin', fileName)
  }
  return path.join(resolveAppRoot(), 'bin', fileName)
}

function resolvePathBinary(binaryName: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): string {
  const command = WINDOWS ? 'where' : 'which'
  const result = spawnSync(command, [binaryName], { encoding: 'utf-8' })
  if (result.status !== 0 || !result.stdout.trim()) {
    return ''
  }

  const lines = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  return lines[0] ?? ''
}

function pathExists(pathValue: string): boolean {
  return Boolean(pathValue) && existsSync(pathValue)
}

export function resolveBinaryPath(configuredPath: string, binaryName: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): string {
  if (pathExists(configuredPath)) {
    return configuredPath
  }

  const bundledPath = resolveBundledPath(binaryName)
  if (pathExists(bundledPath)) {
    return bundledPath
  }

  return resolvePathBinary(binaryName)
}
