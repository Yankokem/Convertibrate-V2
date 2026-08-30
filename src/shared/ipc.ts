export const APP_MODES = ['local', 'youtube', 'spotify'] as const
export type AppMode = (typeof APP_MODES)[number]

export const YOUTUBE_FORMATS = ['MP3', 'MP4'] as const
export type YoutubeFormat = (typeof YOUTUBE_FORMATS)[number]

export const TARGET_EXTENSIONS = ['.mp3', '.mp4'] as const
export type TargetExtension = (typeof TARGET_EXTENSIONS)[number]

export const FALLBACK_PROFILES = ['Archive', 'Web', 'Fast'] as const
export type FallbackProfile = (typeof FALLBACK_PROFILES)[number]

export const CONFLICT_POLICIES = ['ask', 'rename', 'skip', 'overwrite'] as const
export type ConflictPolicy = (typeof CONFLICT_POLICIES)[number]

export const THEME_MODES = ['Auto', 'Light', 'Dark'] as const
export type ThemeMode = (typeof THEME_MODES)[number]

export const JOB_STATUSES = ['Queued', 'Probing', 'Converting', 'Done', 'Skipped', 'Failed', 'Canceled'] as const
export type JobStatus = (typeof JOB_STATUSES)[number]

export interface AppSettings {
  ffmpeg_path: string
  ffprobe_path: string
  output_dir: string
  youtube_output_dir: string
  youtube_format: YoutubeFormat
  allow_lossless_fallback: boolean
  conflict_policy: ConflictPolicy
  open_folder_on_complete: boolean
  profile: FallbackProfile
  theme_mode: ThemeMode
  last_mode: AppMode
  spotify_client_id: string
  spotify_client_secret: string
  download_lrc_files: boolean
  embed_lyrics: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  ffmpeg_path: '',
  ffprobe_path: '',
  output_dir: '',
  youtube_output_dir: '',
  youtube_format: 'MP3',
  allow_lossless_fallback: true,
  conflict_policy: 'ask',
  open_folder_on_complete: true,
  profile: 'Web',
  theme_mode: 'Auto',
  last_mode: 'local',
  spotify_client_id: '',
  spotify_client_secret: '',
  download_lrc_files: true,
  embed_lyrics: true,
}

export interface LocalRunJobInput {
  jobId: string
  inputPath: string
  label: string
  targetExtension: '.mp4'
}

export interface YoutubeExtractRequest {
  url: string
  targetExtension: TargetExtension
}

export interface YoutubeExtractedJob {
  jobId: string
  sourceUrl: string
  title: string
  label: string
  targetExtension: TargetExtension
}

export interface YoutubeRunJobInput {
  jobId: string
  sourceUrl: string
  title: string
  label: string
  targetExtension: TargetExtension
}

export interface LocalRunRequest {
  runId: string
  outputDir: string
  allowLosslessFallback: boolean
  conflictPolicy: ConflictPolicy
  profile: FallbackProfile
  jobs: LocalRunJobInput[]
}

export interface YoutubeRunRequest {
  runId: string
  outputDir: string
  conflictPolicy: ConflictPolicy
  jobs: YoutubeRunJobInput[]
}

export interface SpotifyExtractRequest {
  url: string
}

export interface SpotifyExtractedJob {
  jobId: string
  title: string
  artist: string
  album: string
  duration: number
  coverUrl: string
  sourceUrl: string
  targetExtension: TargetExtension
  label: string
}

export interface SpotifyRunJobInput {
  jobId: string
  title: string
  artist: string
  album: string
  duration?: number
  coverUrl: string
  sourceUrl: string
  targetExtension: TargetExtension
  label: string
}

export interface SpotifyRunRequest {
  runId: string
  outputDir: string
  conflictPolicy: ConflictPolicy
  jobs: SpotifyRunJobInput[]
}

export interface RunSummary {
  converted: number
  converted_copy: number
  converted_fallback: number
  skipped: number
  failed: number
  canceled: number
  renamed: number
  overwritten: number
  skipped_existing: number
}

export interface HistoryJob {
  jobId: string
  label: string
  status: JobStatus
  outputPath?: string
  detail?: string
}

export interface HistoryEntry {
  id: string
  createdAt: string
  mode: AppMode
  outputDir: string
  summary: RunSummary
  jobs: HistoryJob[]
}

export interface PreviewRequest {
  mediaPath: string
}

export interface PreviewResponse {
  filename: string
  duration: string
  videoCodec: string
  audioCodec: string
  resolution: string
  thumbnailPath: string
}

export interface ImageToPdfRequest {
  runId: string
  outputDir: string
  files: string[]
  pageSize: 'A4' | 'Letter' | 'Fit'
  orientation: 'Auto' | 'Portrait' | 'Landscape'
  merge: boolean
  conflictPolicy: ConflictPolicy
}

export interface WordToPdfRequest {
  runId: string
  outputDir: string
  files: string[]
  margins: 'Normal' | 'Narrow' | 'None'
  conflictPolicy: ConflictPolicy
}

export interface ImageConverterRequest {
  runId: string
  outputDir: string
  files: string[]
  targetFormat: 'JPEG' | 'PNG' | 'WEBP' | 'BMP'
  quality: number
  conflictPolicy: ConflictPolicy
}

export interface ToolsStatus {
  ffmpegReady: boolean
  ffprobeReady: boolean
  ytDlpReady: boolean
  ffmpegPath: string
  ffprobePath: string
  ytDlpPath: string
  issues: string[]
}

export interface QueueItemState {
  jobId: string
  label: string
  inputPath?: string
  sourceUrl?: string
  targetExtension: TargetExtension
  status: JobStatus
  progress: number
  detail: string
  outputPath?: string
  title?: string
  artist?: string
  album?: string
  coverUrl?: string
  duration?: number
}

export interface ConversionStatusEvent {
  kind: 'status'
  runId: string
  jobId: string
  status: JobStatus
  progress: number
  detail: string
  etaSeconds: number
  outputPath?: string
}

export interface ConversionLogEvent {
  kind: 'log'
  runId: string
  message: string
}

export interface ConversionDoneEvent {
  kind: 'done'
  runId: string
  summary: RunSummary
  jobs: HistoryJob[]
  mode: AppMode
  outputDir: string
}

export type ConversionEvent = ConversionStatusEvent | ConversionLogEvent | ConversionDoneEvent

export const IPC = {
  SETTINGS_GET: 'settings:get',
  SETTINGS_SAVE: 'settings:save',
  HISTORY_GET: 'history:get',
  HISTORY_CLEAR: 'history:clear',
  TOOLS_STATUS: 'tools:status',
  PICK_LOCAL_FILES: 'dialog:pick-local-files',
  PICK_LOCAL_FOLDER: 'dialog:pick-local-folder',
  PICK_OUTPUT_FOLDER: 'dialog:pick-output-folder',
  MEDIA_PREVIEW: 'media:preview',
  YOUTUBE_EXTRACT: 'youtube:extract-jobs',
  LOCAL_START: 'conversion:local:start',
  YOUTUBE_START: 'conversion:youtube:start',
  SPOTIFY_EXTRACT: 'spotify:extract-jobs',
  SPOTIFY_START: 'conversion:spotify:start',
  IMAGE_TO_PDF_START: 'conversion:image-to-pdf:start',
  WORD_TO_PDF_START: 'conversion:word-to-pdf:start',
  IMAGE_CONVERT_START: 'conversion:image-convert:start',
  CONVERSION_CANCEL: 'conversion:cancel',
  OPEN_PATH: 'app:open-path',
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE_TOGGLE: 'window:maximize-toggle',
  WINDOW_IS_MAXIMIZED: 'window:is-maximized',
  WINDOW_CLOSE: 'window:close',
  WINDOW_SET_SIZE: 'window:set-size',
  CONVERSION_EVENT: 'conversion:event',
} as const

export interface ConvertibrateApi {
  getSettings: () => Promise<AppSettings>
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  getHistory: () => Promise<HistoryEntry[]>
  clearHistory: () => Promise<void>
  getToolsStatus: () => Promise<ToolsStatus>
  pickLocalFiles: (filters?: Array<{ name: string; extensions: string[] }>) => Promise<string[]>
  pickLocalFolder: () => Promise<string[]>
  pickOutputFolder: (initialPath?: string) => Promise<string | null>
  loadPreview: (request: PreviewRequest) => Promise<PreviewResponse | null>
  extractYoutubeJobs: (request: YoutubeExtractRequest) => Promise<YoutubeExtractedJob[]>
  extractSpotifyJobs: (request: SpotifyExtractRequest) => Promise<SpotifyExtractedJob[]>
  startLocalConversion: (request: LocalRunRequest) => Promise<{ accepted: true }>
  startYoutubeConversion: (request: YoutubeRunRequest) => Promise<{ accepted: true }>
  startSpotifyConversion: (request: SpotifyRunRequest) => Promise<{ accepted: true }>
  startImageToPdfConversion: (request: ImageToPdfRequest) => Promise<{ accepted: true }>
  startWordToPdfConversion: (request: WordToPdfRequest) => Promise<{ accepted: true }>
  startImageConversion: (request: ImageConverterRequest) => Promise<{ accepted: true }>
  cancelConversion: (runId: string) => Promise<void>
  openPath: (pathValue: string) => Promise<boolean>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<void>
  isWindowMaximized: () => Promise<boolean>
  closeWindow: () => Promise<void>
  setWindowSize: (width: number, height: number, resizable: boolean) => Promise<void>
  onConversionEvent: (callback: (event: ConversionEvent) => void) => () => void
}
