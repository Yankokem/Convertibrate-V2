import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { existsSync, mkdirSync, promises, rmSync, renameSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { spawn, spawnSync } from "node:child_process";
import os from "node:os";
const APP_MODES = ["local", "youtube"];
const YOUTUBE_FORMATS = ["MP3", "MP4"];
const FALLBACK_PROFILES = ["Archive", "Web", "Fast"];
const CONFLICT_POLICIES = ["ask", "rename", "skip", "overwrite"];
const THEME_MODES = ["Auto", "Light", "Dark"];
const DEFAULT_SETTINGS = {
  ffmpeg_path: "",
  ffprobe_path: "",
  output_dir: "",
  youtube_output_dir: "",
  youtube_format: "MP3",
  allow_lossless_fallback: true,
  conflict_policy: "ask",
  open_folder_on_complete: true,
  profile: "Web",
  theme_mode: "Auto",
  last_mode: "local"
};
const IPC = {
  SETTINGS_GET: "settings:get",
  SETTINGS_SAVE: "settings:save",
  HISTORY_GET: "history:get",
  HISTORY_CLEAR: "history:clear",
  TOOLS_STATUS: "tools:status",
  PICK_LOCAL_FILES: "dialog:pick-local-files",
  PICK_LOCAL_FOLDER: "dialog:pick-local-folder",
  PICK_OUTPUT_FOLDER: "dialog:pick-output-folder",
  MEDIA_PREVIEW: "media:preview",
  YOUTUBE_EXTRACT: "youtube:extract-jobs",
  LOCAL_START: "conversion:local:start",
  YOUTUBE_START: "conversion:youtube:start",
  CONVERSION_CANCEL: "conversion:cancel",
  OPEN_PATH: "app:open-path",
  WINDOW_MINIMIZE: "window:minimize",
  WINDOW_MAXIMIZE_TOGGLE: "window:maximize-toggle",
  WINDOW_IS_MAXIMIZED: "window:is-maximized",
  WINDOW_CLOSE: "window:close",
  CONVERSION_EVENT: "conversion:event"
};
const VIDEO_CODECS_MP4_COPY_SAFE = /* @__PURE__ */ new Set(["h264", "hevc", "mpeg4", "av1", "vp9"]);
const AUDIO_CODECS_MP4_COPY_SAFE = /* @__PURE__ */ new Set(["aac", "mp3", "alac", "ac3", "eac3"]);
const SUBTITLE_CODECS_MP4_COPY_SAFE = /* @__PURE__ */ new Set(["mov_text", "tx3g"]);
const PRESET_BY_PROFILE = {
  Archive: "slow",
  Web: "medium",
  Fast: "ultrafast"
};
async function runCommandCapture$1(command, args) {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8");
    });
    child.once("error", (error) => reject(error));
    child.once("close", (code) => {
      resolve({
        code: code ?? -1,
        stdout,
        stderr
      });
    });
  });
}
function parseTimeToSeconds(value) {
  const [hh, mm, ss] = value.split(":");
  if (!hh || !mm || !ss) {
    return 0;
  }
  const parsed = Number(hh) * 3600 + Number(mm) * 60 + Number(ss);
  return Number.isFinite(parsed) ? parsed : 0;
}
function secondsToHms(value) {
  if (!Number.isFinite(value) || value <= 0) {
    return "--:--";
  }
  const seconds = Math.floor(value);
  const hh = Math.floor(seconds / 3600);
  const mm = Math.floor(seconds % 3600 / 60);
  const ss = seconds % 60;
  if (hh > 0) {
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  }
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}
async function probeFile(ffprobePath, mediaPath) {
  var _a;
  const command = [
    "-v",
    "error",
    "-show_entries",
    "format=duration:stream=codec_type,codec_name",
    "-of",
    "json",
    mediaPath
  ];
  const completed = await runCommandCapture$1(ffprobePath, command);
  if (completed.code !== 0) {
    return {
      ok: false,
      error: completed.stderr.trim() || "ffprobe failed",
      duration: 0,
      videoCopySafe: false,
      audioCopySafe: false,
      subtitleCopySafe: false,
      blockers: []
    };
  }
  let payload;
  try {
    payload = JSON.parse(completed.stdout);
  } catch {
    return {
      ok: false,
      error: "Unable to parse ffprobe output",
      duration: 0,
      videoCopySafe: false,
      audioCopySafe: false,
      subtitleCopySafe: false,
      blockers: []
    };
  }
  const streams = payload.streams ?? [];
  if (!streams.length) {
    return {
      ok: false,
      error: "No media streams found",
      duration: 0,
      videoCopySafe: false,
      audioCopySafe: false,
      subtitleCopySafe: false,
      blockers: []
    };
  }
  let videoCopySafe = true;
  let audioCopySafe = true;
  let subtitleCopySafe = true;
  const blockers = [];
  for (const stream of streams) {
    const codecType = stream.codec_type ?? "";
    const codecName = (stream.codec_name ?? "").toLowerCase();
    if (codecType === "video" && !VIDEO_CODECS_MP4_COPY_SAFE.has(codecName)) {
      videoCopySafe = false;
      blockers.push(`video:${codecName}`);
    }
    if (codecType === "audio" && !AUDIO_CODECS_MP4_COPY_SAFE.has(codecName)) {
      audioCopySafe = false;
      blockers.push(`audio:${codecName}`);
    }
    if (codecType === "subtitle" && !SUBTITLE_CODECS_MP4_COPY_SAFE.has(codecName)) {
      subtitleCopySafe = false;
      blockers.push(`subtitle:${codecName}`);
    }
  }
  const duration = Number(((_a = payload.format) == null ? void 0 : _a.duration) ?? 0);
  return {
    ok: true,
    error: "",
    duration: Number.isFinite(duration) ? duration : 0,
    videoCopySafe,
    audioCopySafe,
    subtitleCopySafe,
    blockers
  };
}
async function loadPreviewData(ffmpegPath, ffprobePath, mediaPath) {
  var _a;
  const command = [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_type,codec_name,width,height:format=duration",
    "-of",
    "json",
    mediaPath
  ];
  const completed = await runCommandCapture$1(ffprobePath, command);
  if (completed.code !== 0) {
    throw new Error(completed.stderr.trim() || "Unable to load preview metadata");
  }
  const payload = JSON.parse(completed.stdout);
  let videoCodec = "-";
  let audioCodec = "-";
  let resolution = "-";
  for (const stream of payload.streams ?? []) {
    if (stream.codec_type === "video" && videoCodec === "-") {
      videoCodec = stream.codec_name ?? "-";
      if (stream.width && stream.height) {
        resolution = `${stream.width}x${stream.height}`;
      }
      continue;
    }
    if (stream.codec_type === "audio" && audioCodec === "-") {
      audioCodec = stream.codec_name ?? "-";
    }
  }
  const thumbDir = path.join(os.tmpdir(), "convertibrate_previews");
  if (!existsSync(thumbDir)) {
    mkdirSync(thumbDir, { recursive: true });
  }
  const thumbnailPath = path.join(thumbDir, `preview_${Date.now()}.png`);
  const thumbResult = await runCommandCapture$1(ffmpegPath, [
    "-hide_banner",
    "-v",
    "error",
    "-ss",
    "00:00:01",
    "-i",
    mediaPath,
    "-frames:v",
    "1",
    "-y",
    thumbnailPath
  ]);
  const duration = Number(((_a = payload.format) == null ? void 0 : _a.duration) ?? 0);
  return {
    filename: path.basename(mediaPath),
    duration: secondsToHms(duration),
    videoCodec,
    audioCodec,
    resolution,
    thumbnailPath: thumbResult.code === 0 && existsSync(thumbnailPath) ? thumbnailPath : ""
  };
}
async function runFfmpegJob(params) {
  const tempOutput = `${params.outputPath}.tmp.mp4`;
  const args = [
    "-hide_banner",
    "-v",
    "error",
    "-progress",
    "pipe:1",
    "-i",
    params.inputPath,
    "-map",
    "0",
    ...params.codecArgs,
    "-movflags",
    "+faststart",
    "-y",
    tempOutput
  ];
  return await new Promise((resolve) => {
    const child = spawn(params.ffmpegPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let aborted = false;
    const stderrLines = [];
    const terminate = () => {
      aborted = true;
      if (!child.killed) {
        child.kill("SIGTERM");
      }
    };
    if (params.signal.aborted) {
      terminate();
    }
    params.signal.addEventListener("abort", terminate, { once: true });
    const stdoutReader = createInterface({ input: child.stdout });
    stdoutReader.on("line", (line) => {
      const [key, value] = line.split("=", 2);
      if (!key || !value) {
        return;
      }
      if (key === "out_time" && params.duration > 0) {
        const currentSeconds = parseTimeToSeconds(value);
        const progress = Math.max(0, Math.min(100, currentSeconds / params.duration * 100));
        params.onProgress({
          progress,
          etaSeconds: Math.max(0, params.duration - currentSeconds)
        });
      }
      if (key === "progress" && value === "end") {
        params.onProgress({ progress: 100, etaSeconds: 0 });
      }
    });
    const stderrReader = createInterface({ input: child.stderr });
    stderrReader.on("line", (line) => {
      const clean = line.trim();
      if (clean) {
        stderrLines.push(clean);
      }
    });
    child.once("error", (error) => {
      params.signal.removeEventListener("abort", terminate);
      if (existsSync(tempOutput)) {
        rmSync(tempOutput, { force: true });
      }
      resolve({ aborted: false, ok: false, error: `Unable to start ffmpeg: ${error.message}` });
    });
    child.once("close", (code) => {
      params.signal.removeEventListener("abort", terminate);
      stdoutReader.close();
      stderrReader.close();
      if (aborted || params.signal.aborted) {
        if (existsSync(tempOutput)) {
          rmSync(tempOutput, { force: true });
        }
        resolve({ aborted: true, ok: false, error: "Canceled by user" });
        return;
      }
      if (code !== 0) {
        if (existsSync(tempOutput)) {
          rmSync(tempOutput, { force: true });
        }
        resolve({
          aborted: false,
          ok: false,
          error: stderrLines.at(-1) ?? `${params.detail} failed`
        });
        return;
      }
      renameSync(tempOutput, params.outputPath);
      resolve({ aborted: false, ok: true, error: "" });
    });
  });
}
async function runLocalConversion(context) {
  const summary = {
    converted: 0,
    converted_copy: 0,
    converted_fallback: 0,
    skipped: 0,
    failed: 0,
    canceled: 0,
    renamed: 0,
    overwritten: 0,
    skipped_existing: 0
  };
  const historyJobs = [];
  for (let index = 0; index < context.jobs.length; index += 1) {
    const job = context.jobs[index];
    const outputPath = context.resolvedOutputs.get(job.jobId);
    if (!outputPath) {
      summary.skipped += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Skipped",
        detail: "Output skipped due to conflict policy."
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Skipped",
        progress: 0,
        detail: "Skipped existing output",
        etaSeconds: 0
      });
      continue;
    }
    if (context.signal.aborted) {
      summary.canceled += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Canceled",
        detail: "Canceled before start"
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Canceled",
        progress: 0,
        detail: "Canceled before start",
        etaSeconds: 0
      });
      continue;
    }
    context.onStatus({
      jobId: job.jobId,
      status: "Probing",
      progress: 0,
      detail: "Checking stream compatibility",
      etaSeconds: 0
    });
    const probe = await probeFile(context.ffprobePath, job.inputPath);
    if (!probe.ok) {
      summary.failed += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Failed",
        detail: probe.error
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Failed",
        progress: 0,
        detail: probe.error,
        etaSeconds: 0
      });
      context.onLog(`Failed ${job.label}: ${probe.error}`);
      continue;
    }
    const needsFallback = !(probe.videoCopySafe && probe.audioCopySafe && probe.subtitleCopySafe);
    if (needsFallback && !context.allowLosslessFallback) {
      const reason = `Incompatible for direct stream copy: ${probe.blockers.join(", ")}`;
      summary.skipped += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Skipped",
        detail: reason
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Skipped",
        progress: 0,
        detail: reason,
        etaSeconds: 0
      });
      context.onLog(`Skipped ${job.label}: ${reason}`);
      continue;
    }
    const codecArgs = needsFallback ? [
      "-c:v",
      "libx264",
      "-qp",
      "0",
      "-preset",
      PRESET_BY_PROFILE[context.profile],
      "-c:a",
      "alac",
      ...probe.subtitleCopySafe ? ["-c:s", "copy"] : ["-sn"]
    ] : ["-c", "copy"];
    const detail = needsFallback ? `Fallback lossless (${probe.blockers.join(", ")})` : "Stream copy";
    context.onStatus({
      jobId: job.jobId,
      status: "Converting",
      progress: 0,
      detail,
      etaSeconds: 0
    });
    const conversionResult = await runFfmpegJob({
      ffmpegPath: context.ffmpegPath,
      inputPath: job.inputPath,
      outputPath,
      duration: probe.duration,
      codecArgs,
      detail,
      signal: context.signal,
      onProgress: ({ progress, etaSeconds }) => {
        context.onStatus({
          jobId: job.jobId,
          status: "Converting",
          progress,
          detail,
          etaSeconds
        });
      }
    });
    if (conversionResult.aborted) {
      summary.canceled += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Canceled",
        detail: "Canceled by user"
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Canceled",
        progress: 0,
        detail: "Canceled by user",
        etaSeconds: 0
      });
      continue;
    }
    if (!conversionResult.ok) {
      summary.failed += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Failed",
        detail: conversionResult.error
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Failed",
        progress: 0,
        detail: conversionResult.error,
        etaSeconds: 0
      });
      context.onLog(`Failed ${job.label}: ${conversionResult.error}`);
      continue;
    }
    summary.converted += 1;
    if (needsFallback) {
      summary.converted_fallback += 1;
    } else {
      summary.converted_copy += 1;
    }
    historyJobs.push({
      jobId: job.jobId,
      label: job.label,
      status: "Done",
      outputPath,
      detail
    });
    context.onStatus({
      jobId: job.jobId,
      status: "Done",
      progress: 100,
      detail: `Saved: ${path.basename(outputPath)}`,
      etaSeconds: 0,
      outputPath
    });
    context.onLog(`Converted ${job.label} -> ${path.basename(outputPath)}`);
  }
  await promises.mkdir(path.dirname(context.ffmpegPath), { recursive: true }).catch(() => void 0);
  return {
    summary,
    historyJobs
  };
}
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const WINDOWS = process.platform === "win32";
function executableName(binaryName) {
  return WINDOWS ? `${binaryName}.exe` : binaryName;
}
function resolveAppRoot() {
  if (process.env.APP_ROOT) {
    return process.env.APP_ROOT;
  }
  return path.resolve(moduleDir, "../../..");
}
function resolveConfigDir() {
  const baseDir = app.isPackaged ? app.getPath("userData") : resolveAppRoot();
  return path.join(baseDir, "config");
}
function ensureConfigDir() {
  const configDir = resolveConfigDir();
  if (!existsSync(configDir)) {
    mkdirSync(configDir, { recursive: true });
  }
  return configDir;
}
function resolveSettingsFilePath() {
  return path.join(ensureConfigDir(), "settings.json");
}
function resolveHistoryFilePath() {
  return path.join(ensureConfigDir(), "history.json");
}
function resolveBundledPath(binaryName) {
  const fileName = executableName(binaryName);
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "bin", fileName);
  }
  return path.join(resolveAppRoot(), "bin", fileName);
}
function resolvePathBinary(binaryName) {
  const command = WINDOWS ? "where" : "which";
  const result = spawnSync(command, [binaryName], { encoding: "utf-8" });
  if (result.status !== 0 || !result.stdout.trim()) {
    return "";
  }
  const lines = result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines[0] ?? "";
}
function pathExists(pathValue) {
  return Boolean(pathValue) && existsSync(pathValue);
}
function resolveBinaryPath(configuredPath, binaryName) {
  if (pathExists(configuredPath)) {
    return configuredPath;
  }
  const bundledPath = resolveBundledPath(binaryName);
  if (pathExists(bundledPath)) {
    return bundledPath;
  }
  return resolvePathBinary(binaryName);
}
function resolveTools(settings) {
  return {
    ffmpegPath: resolveBinaryPath(settings.ffmpeg_path, "ffmpeg"),
    ffprobePath: resolveBinaryPath(settings.ffprobe_path, "ffprobe"),
    ytDlpPath: resolveBinaryPath("", "yt-dlp")
  };
}
function getToolsStatus(settings) {
  const resolved = resolveTools(settings);
  const issues = [];
  if (!resolved.ffmpegPath || !existsSync(resolved.ffmpegPath)) {
    issues.push("ffmpeg binary not found");
  }
  if (!resolved.ffprobePath || !existsSync(resolved.ffprobePath)) {
    issues.push("ffprobe binary not found");
  }
  if (!resolved.ytDlpPath || !existsSync(resolved.ytDlpPath)) {
    issues.push("yt-dlp binary not found");
  }
  return {
    ffmpegReady: Boolean(resolved.ffmpegPath) && existsSync(resolved.ffmpegPath),
    ffprobeReady: Boolean(resolved.ffprobePath) && existsSync(resolved.ffprobePath),
    ytDlpReady: Boolean(resolved.ytDlpPath) && existsSync(resolved.ytDlpPath),
    ffmpegPath: resolved.ffmpegPath,
    ffprobePath: resolved.ffprobePath,
    ytDlpPath: resolved.ytDlpPath,
    issues
  };
}
const INVALID_FILENAME_CHARS = /[<>:"/\\|?*]/g;
const SHELL_SPECIAL_CHARS = /[;|&$><`]/;
function sanitizeFilename(value, fallback = "video") {
  const cleaned = value.trim().replace(INVALID_FILENAME_CHARS, "").replace(/[\s]+/g, " ").trim();
  const normalized = cleaned.replace(/[. ]+$/g, "");
  return normalized || fallback;
}
function sanitizeYoutubeUrl(url) {
  return url.trim();
}
function hasShellSpecialCharacters(value) {
  return SHELL_SPECIAL_CHARS.test(value);
}
const YOUTUBE_URL_PATTERN = /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[\w-]+/i;
const ACCEPTED_INPUT_EXTENSIONS = /* @__PURE__ */ new Set([".avi", ".mov", ".mkv", ".mp4"]);
function isYoutubeUrl(value) {
  return YOUTUBE_URL_PATTERN.test(value.trim());
}
function assertSafeYoutubeUrl(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("URL is required.");
  }
  if (!isYoutubeUrl(trimmed)) {
    throw new Error("Only valid YouTube URLs are supported.");
  }
  if (hasShellSpecialCharacters(trimmed)) {
    throw new Error("URL contains unsafe characters.");
  }
}
function normalizeSettings(input) {
  const merged = {
    ...DEFAULT_SETTINGS,
    ...input
  };
  if (!YOUTUBE_FORMATS.includes(merged.youtube_format)) {
    merged.youtube_format = DEFAULT_SETTINGS.youtube_format;
  }
  if (!CONFLICT_POLICIES.includes(merged.conflict_policy)) {
    merged.conflict_policy = DEFAULT_SETTINGS.conflict_policy;
  }
  if (!FALLBACK_PROFILES.includes(merged.profile)) {
    merged.profile = DEFAULT_SETTINGS.profile;
  }
  if (!THEME_MODES.includes(merged.theme_mode)) {
    merged.theme_mode = DEFAULT_SETTINGS.theme_mode;
  }
  if (!APP_MODES.includes(merged.last_mode)) {
    merged.last_mode = DEFAULT_SETTINGS.last_mode;
  }
  merged.ffmpeg_path = (merged.ffmpeg_path ?? "").trim();
  merged.ffprobe_path = (merged.ffprobe_path ?? "").trim();
  merged.output_dir = (merged.output_dir ?? "").trim();
  merged.youtube_output_dir = (merged.youtube_output_dir ?? "").trim();
  return merged;
}
function readJsonFile(filePath, fallback) {
  if (!existsSync(filePath)) {
    return fallback;
  }
  try {
    const raw = readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function writeJsonFile(filePath, payload) {
  ensureConfigDir();
  writeFileSync(filePath, JSON.stringify(payload, null, 2), "utf-8");
}
function getSettings() {
  const settingsPath = resolveSettingsFilePath();
  const loaded = readJsonFile(settingsPath, DEFAULT_SETTINGS);
  const normalized = normalizeSettings(loaded);
  const resolved = resolveTools(normalized);
  if (!normalized.ffmpeg_path && resolved.ffmpegPath) {
    normalized.ffmpeg_path = resolved.ffmpegPath;
  }
  if (!normalized.ffprobe_path && resolved.ffprobePath) {
    normalized.ffprobe_path = resolved.ffprobePath;
  }
  if (!existsSync(settingsPath) || loaded.ffmpeg_path !== normalized.ffmpeg_path || loaded.ffprobe_path !== normalized.ffprobe_path) {
    writeJsonFile(settingsPath, normalized);
  }
  return normalized;
}
function saveSettings(patch) {
  const current = getSettings();
  const merged = normalizeSettings({ ...current, ...patch });
  writeJsonFile(resolveSettingsFilePath(), merged);
  return merged;
}
function getHistory() {
  const history = readJsonFile(resolveHistoryFilePath(), []);
  return Array.isArray(history) ? history : [];
}
function appendHistory(entry) {
  const history = getHistory();
  const next = [entry, ...history].slice(0, 200);
  writeJsonFile(resolveHistoryFilePath(), next);
  return next;
}
function clearHistory() {
  writeJsonFile(resolveHistoryFilePath(), []);
}
function toOutputPath(outputDir, labelOrName, extension) {
  const stem = path.basename(labelOrName, path.extname(labelOrName));
  return path.join(outputDir, `${stem}${extension}`);
}
function autoRenamedOutput(outputDir, fileStem, extension, reserved) {
  let candidate = path.join(outputDir, `${fileStem}${extension}`);
  if (!existsSync(candidate) && !reserved.has(candidate)) {
    return candidate;
  }
  let index = 1;
  while (true) {
    candidate = path.join(outputDir, `${fileStem}_${index}${extension}`);
    if (!existsSync(candidate) && !reserved.has(candidate)) {
      return candidate;
    }
    index += 1;
  }
}
async function resolveOutputPaths(event, jobs, outputDir, conflictPolicy) {
  const reserved = /* @__PURE__ */ new Set();
  const outputs = /* @__PURE__ */ new Map();
  let renamed = 0;
  let overwritten = 0;
  let skippedExisting = 0;
  const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? void 0;
  for (const job of jobs) {
    const initial = toOutputPath(outputDir, job.outputNameSource, job.targetExtension);
    if (!existsSync(initial) && !reserved.has(initial)) {
      outputs.set(job.jobId, initial);
      reserved.add(initial);
      continue;
    }
    if (conflictPolicy === "overwrite") {
      outputs.set(job.jobId, initial);
      reserved.add(initial);
      overwritten += 1;
      continue;
    }
    if (conflictPolicy === "skip") {
      skippedExisting += 1;
      continue;
    }
    if (conflictPolicy === "rename") {
      const renamedPath = autoRenamedOutput(
        outputDir,
        path.basename(job.outputNameSource, path.extname(job.outputNameSource)),
        job.targetExtension,
        reserved
      );
      outputs.set(job.jobId, renamedPath);
      reserved.add(renamedPath);
      renamed += 1;
      continue;
    }
    const messageOptions = {
      type: "question",
      title: "Output Exists",
      message: `Output file exists for ${job.label}`,
      detail: "Overwrite, auto-rename, or skip this file?",
      buttons: ["Overwrite", "Auto-rename", "Skip"],
      defaultId: 1,
      cancelId: 2,
      noLink: true
    };
    const answer = ownerWindow ? await dialog.showMessageBox(ownerWindow, messageOptions) : await dialog.showMessageBox(messageOptions);
    if (answer.response === 0) {
      outputs.set(job.jobId, initial);
      reserved.add(initial);
      overwritten += 1;
    } else if (answer.response === 1) {
      const renamedPath = autoRenamedOutput(
        outputDir,
        path.basename(job.outputNameSource, path.extname(job.outputNameSource)),
        job.targetExtension,
        reserved
      );
      outputs.set(job.jobId, renamedPath);
      reserved.add(renamedPath);
      renamed += 1;
    } else {
      skippedExisting += 1;
    }
  }
  return {
    outputs,
    renamed,
    overwritten,
    skippedExisting
  };
}
const activeRuns = /* @__PURE__ */ new Map();
function beginRun(runId) {
  if (activeRuns.has(runId)) {
    throw new Error(`Run ${runId} is already active.`);
  }
  const controller = new AbortController();
  activeRuns.set(runId, controller);
  return controller;
}
function cancelRun(runId) {
  const controller = activeRuns.get(runId);
  if (!controller) {
    return;
  }
  controller.abort();
  activeRuns.delete(runId);
}
function finishRun(runId) {
  activeRuns.delete(runId);
}
function emitConversionEvent(event, payload) {
  event.sender.send(IPC.CONVERSION_EVENT, payload);
}
async function collectMediaFiles(root) {
  const stack = [root];
  const files = [];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = await promises.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
        continue;
      }
      if (entry.isFile()) {
        const extension = path.extname(entry.name).toLowerCase();
        if (ACCEPTED_INPUT_EXTENSIONS.has(extension)) {
          files.push(fullPath);
        }
      }
    }
  }
  return files;
}
function buildHistoryEntry$1(params) {
  return {
    id: `run_${Date.now()}`,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    mode: params.mode,
    outputDir: params.outputDir,
    summary: params.summary,
    jobs: params.jobs
  };
}
function registerConversionHandlers() {
  ipcMain.handle(IPC.TOOLS_STATUS, async () => {
    return getToolsStatus(getSettings());
  });
  ipcMain.handle(IPC.PICK_LOCAL_FILES, async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? void 0;
    const openOptions = {
      title: "Select video files",
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "Video Files",
          extensions: ["avi", "mov", "mkv", "mp4"]
        }
      ]
    };
    const selected = ownerWindow ? await dialog.showOpenDialog(ownerWindow, openOptions) : await dialog.showOpenDialog(openOptions);
    return selected.canceled ? [] : selected.filePaths;
  });
  ipcMain.handle(IPC.PICK_LOCAL_FOLDER, async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? void 0;
    const openOptions = {
      title: "Select folder",
      properties: ["openDirectory"]
    };
    const selected = ownerWindow ? await dialog.showOpenDialog(ownerWindow, openOptions) : await dialog.showOpenDialog(openOptions);
    if (selected.canceled || selected.filePaths.length === 0) {
      return [];
    }
    return await collectMediaFiles(selected.filePaths[0]);
  });
  ipcMain.handle(IPC.PICK_OUTPUT_FOLDER, async (event, initialPath) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? void 0;
    const openOptions = {
      title: "Select output folder",
      defaultPath: initialPath,
      properties: ["openDirectory", "createDirectory"]
    };
    const selected = ownerWindow ? await dialog.showOpenDialog(ownerWindow, openOptions) : await dialog.showOpenDialog(openOptions);
    if (selected.canceled || selected.filePaths.length === 0) {
      return null;
    }
    return selected.filePaths[0];
  });
  ipcMain.handle(IPC.MEDIA_PREVIEW, async (_event, request) => {
    const settings = getSettings();
    const tools = resolveTools(settings);
    if (!tools.ffmpegPath || !tools.ffprobePath) {
      return null;
    }
    try {
      return await loadPreviewData(tools.ffmpegPath, tools.ffprobePath, request.mediaPath);
    } catch {
      return null;
    }
  });
  ipcMain.handle(IPC.LOCAL_START, async (event, request) => {
    const settings = getSettings();
    const tools = resolveTools(settings);
    if (!tools.ffmpegPath || !tools.ffprobePath) {
      throw new Error("FFmpeg or FFprobe binary could not be resolved.");
    }
    await promises.mkdir(request.outputDir, { recursive: true });
    const preflight = await resolveOutputPaths(
      event,
      request.jobs.map((job) => ({
        jobId: job.jobId,
        label: job.label,
        outputNameSource: job.inputPath,
        targetExtension: ".mp4"
      })),
      request.outputDir,
      request.conflictPolicy
    );
    const controller = beginRun(request.runId);
    void (async () => {
      try {
        const sendStatus = (payload) => {
          emitConversionEvent(event, {
            kind: "status",
            runId: request.runId,
            ...payload
          });
        };
        const sendLog = (message) => {
          const payload = {
            kind: "log",
            runId: request.runId,
            message
          };
          emitConversionEvent(event, payload);
        };
        const result = await runLocalConversion({
          runId: request.runId,
          jobs: request.jobs,
          resolvedOutputs: preflight.outputs,
          ffmpegPath: tools.ffmpegPath,
          ffprobePath: tools.ffprobePath,
          allowLosslessFallback: request.allowLosslessFallback,
          profile: request.profile,
          signal: controller.signal,
          onStatus: sendStatus,
          onLog: sendLog
        });
        result.summary.renamed = preflight.renamed;
        result.summary.overwritten = preflight.overwritten;
        result.summary.skipped_existing = preflight.skippedExisting;
        const donePayload = {
          kind: "done",
          runId: request.runId,
          summary: result.summary,
          jobs: result.historyJobs,
          mode: "local",
          outputDir: request.outputDir
        };
        emitConversionEvent(event, donePayload);
        appendHistory(
          buildHistoryEntry$1({
            mode: "local",
            outputDir: request.outputDir,
            summary: result.summary,
            jobs: result.historyJobs
          })
        );
        if (settings.open_folder_on_complete) {
          void shell.openPath(request.outputDir);
        }
      } catch (error) {
        const payload = {
          kind: "log",
          runId: request.runId,
          message: error instanceof Error ? error.message : "Local conversion failed unexpectedly."
        };
        emitConversionEvent(event, payload);
        emitConversionEvent(event, {
          kind: "done",
          runId: request.runId,
          summary: {
            converted: 0,
            converted_copy: 0,
            converted_fallback: 0,
            skipped: 0,
            failed: request.jobs.length,
            canceled: 0,
            renamed: 0,
            overwritten: 0,
            skipped_existing: 0
          },
          jobs: [],
          mode: "local",
          outputDir: request.outputDir
        });
      } finally {
        finishRun(request.runId);
      }
    })();
    return { accepted: true };
  });
  ipcMain.handle(IPC.CONVERSION_CANCEL, async (_event, runId) => {
    cancelRun(runId);
  });
}
async function runCommandCapture(command, args) {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8");
    });
    child.once("error", (error) => reject(error));
    child.once("close", (code) => {
      resolve({
        code: code ?? -1,
        stdout,
        stderr
      });
    });
  });
}
function parseEtaToSeconds(raw) {
  if (!raw) {
    return 0;
  }
  const parts = raw.split(":").map((part) => Number(part));
  if (parts.some((part) => Number.isNaN(part))) {
    return 0;
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] ?? 0;
}
function makeOutputTemplate(outputPath) {
  return `${outputPath.slice(0, outputPath.length - path.extname(outputPath).length)}.%(ext)s`;
}
async function resolveProducedFile(outputPath) {
  var _a;
  if (existsSync(outputPath)) {
    return outputPath;
  }
  const directory = path.dirname(outputPath);
  const baseStem = path.basename(outputPath, path.extname(outputPath));
  const files = await promises.readdir(directory).catch(() => []);
  const matches = files.filter((name) => path.basename(name, path.extname(name)) === baseStem).map((name) => path.join(directory, name));
  if (!matches.length) {
    return null;
  }
  const stats = await Promise.all(
    matches.map(async (filePath) => ({
      filePath,
      stat: await promises.stat(filePath)
    }))
  );
  stats.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  return ((_a = stats[0]) == null ? void 0 : _a.filePath) ?? null;
}
async function extractYoutubeJobs(params) {
  const sanitized = sanitizeYoutubeUrl(params.url);
  assertSafeYoutubeUrl(sanitized);
  const command = [
    "--dump-single-json",
    "--flat-playlist",
    "--no-warnings",
    "--skip-download",
    sanitized
  ];
  const completed = await runCommandCapture(params.ytDlpPath, command);
  if (completed.code !== 0) {
    throw new Error(completed.stderr.trim() || "yt-dlp could not inspect URL");
  }
  const payload = JSON.parse(completed.stdout);
  const extension = params.targetExtension;
  const fromEntry = (entry) => {
    const sourceUrl = entry.webpage_url || (entry.url ? `https://www.youtube.com/watch?v=${entry.url}` : "");
    if (!sourceUrl) {
      return null;
    }
    const title = sanitizeFilename(entry.title || entry.id || "video");
    const idSeed = entry.id || sourceUrl;
    return {
      jobId: `yt_${Buffer.from(idSeed).toString("base64url").slice(0, 12)}`,
      sourceUrl,
      title,
      targetExtension: extension,
      label: `${title} [${extension.slice(1).toUpperCase()}]`
    };
  };
  if (Array.isArray(payload.entries) && payload.entries.length > 0) {
    return payload.entries.map(fromEntry).filter((item) => item !== null);
  }
  const fallbackSource = payload.webpage_url || sanitized;
  const fallbackTitle = sanitizeFilename(payload.title || payload.id || "video");
  return [
    {
      jobId: `yt_${Buffer.from(fallbackSource).toString("base64url").slice(0, 12)}`,
      sourceUrl: fallbackSource,
      title: fallbackTitle,
      targetExtension: extension,
      label: `${fallbackTitle} [${extension.slice(1).toUpperCase()}]`
    }
  ];
}
async function runYoutubeJob(params) {
  const outputTemplate = makeOutputTemplate(params.outputPath);
  const formatArgs = params.targetExtension === ".mp3" ? ["-f", "bestaudio/best", "--extract-audio", "--audio-format", "mp3", "--audio-quality", "0"] : ["-f", "bv*+ba/b", "--merge-output-format", "mp4"];
  const args = [
    "--newline",
    "--no-warnings",
    "--ffmpeg-location",
    path.dirname(params.ffmpegPath),
    "-o",
    outputTemplate,
    ...formatArgs,
    params.sourceUrl
  ];
  return await new Promise((resolve) => {
    const child = spawn(params.ytDlpPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let aborted = false;
    const stderrLines = [];
    const terminate = () => {
      aborted = true;
      if (!child.killed) {
        child.kill("SIGTERM");
      }
    };
    if (params.signal.aborted) {
      terminate();
    }
    params.signal.addEventListener("abort", terminate, { once: true });
    const parseDownloadLine = (line) => {
      const progressMatch = line.match(/\[download\]\s+([\d.]+)%/);
      const etaMatch = line.match(/ETA\s+([\d:]+)/);
      if (progressMatch) {
        const progress = Number(progressMatch[1]);
        const scaled = Math.max(0, Math.min(90, Number.isFinite(progress) ? progress * 0.9 : 0));
        params.onProgress({
          progress: scaled,
          etaSeconds: parseEtaToSeconds((etaMatch == null ? void 0 : etaMatch[1]) ?? ""),
          detail: "Downloading"
        });
      }
      if (line.includes("[ExtractAudio]") || line.includes("Post-process")) {
        params.onProgress({ progress: 95, etaSeconds: 0, detail: "Post-processing" });
      }
    };
    const stdoutReader = createInterface({ input: child.stdout });
    stdoutReader.on("line", parseDownloadLine);
    const stderrReader = createInterface({ input: child.stderr });
    stderrReader.on("line", (line) => {
      const clean = line.trim();
      if (!clean) {
        return;
      }
      stderrLines.push(clean);
      parseDownloadLine(clean);
    });
    child.once("error", (error) => {
      params.signal.removeEventListener("abort", terminate);
      resolve({ ok: false, aborted: false, error: `Unable to start yt-dlp: ${error.message}` });
    });
    child.once("close", async (code) => {
      params.signal.removeEventListener("abort", terminate);
      stdoutReader.close();
      stderrReader.close();
      if (aborted || params.signal.aborted) {
        resolve({ ok: false, aborted: true, error: "Canceled by user" });
        return;
      }
      if (code !== 0) {
        resolve({
          ok: false,
          aborted: false,
          error: stderrLines.at(-1) ?? "yt-dlp failed"
        });
        return;
      }
      const produced = await resolveProducedFile(params.outputPath);
      if (!produced) {
        resolve({ ok: false, aborted: false, error: "yt-dlp finished but no output file was produced" });
        return;
      }
      if (path.resolve(produced) !== path.resolve(params.outputPath)) {
        renameSync(produced, params.outputPath);
      }
      params.onProgress({ progress: 100, etaSeconds: 0, detail: "Completed" });
      resolve({ ok: true, aborted: false, error: "" });
    });
  });
}
async function runYoutubeConversion(context) {
  const summary = {
    converted: 0,
    converted_copy: 0,
    converted_fallback: 0,
    skipped: 0,
    failed: 0,
    canceled: 0,
    renamed: 0,
    overwritten: 0,
    skipped_existing: 0
  };
  const historyJobs = [];
  for (const job of context.jobs) {
    const outputPath = context.resolvedOutputs.get(job.jobId);
    if (!outputPath) {
      summary.skipped += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Skipped",
        detail: "Output skipped due to conflict policy."
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Skipped",
        progress: 0,
        detail: "Skipped existing output",
        etaSeconds: 0
      });
      continue;
    }
    if (context.signal.aborted) {
      summary.canceled += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Canceled",
        detail: "Canceled before start"
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Canceled",
        progress: 0,
        detail: "Canceled before start",
        etaSeconds: 0
      });
      continue;
    }
    context.onStatus({
      jobId: job.jobId,
      status: "Converting",
      progress: 0,
      detail: "Preparing download",
      etaSeconds: 0
    });
    const result = await runYoutubeJob({
      ytDlpPath: context.ytDlpPath,
      ffmpegPath: context.ffmpegPath,
      sourceUrl: job.sourceUrl,
      targetExtension: job.targetExtension,
      outputPath,
      signal: context.signal,
      onProgress: ({ progress, etaSeconds, detail }) => {
        context.onStatus({
          jobId: job.jobId,
          status: "Converting",
          progress,
          detail,
          etaSeconds
        });
      }
    });
    if (result.aborted) {
      summary.canceled += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Canceled",
        detail: "Canceled by user"
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Canceled",
        progress: 0,
        detail: "Canceled by user",
        etaSeconds: 0
      });
      continue;
    }
    if (!result.ok) {
      summary.failed += 1;
      historyJobs.push({
        jobId: job.jobId,
        label: job.label,
        status: "Failed",
        detail: result.error
      });
      context.onStatus({
        jobId: job.jobId,
        status: "Failed",
        progress: 0,
        detail: result.error,
        etaSeconds: 0
      });
      context.onLog(`Failed ${job.label}: ${result.error}`);
      continue;
    }
    summary.converted += 1;
    if (job.targetExtension === ".mp3") {
      summary.converted_fallback += 1;
    } else {
      summary.converted_copy += 1;
    }
    historyJobs.push({
      jobId: job.jobId,
      label: job.label,
      status: "Done",
      outputPath
    });
    context.onStatus({
      jobId: job.jobId,
      status: "Done",
      progress: 100,
      detail: `Saved: ${path.basename(outputPath)}`,
      etaSeconds: 0,
      outputPath
    });
    context.onLog(`Converted ${job.label} -> ${path.basename(outputPath)}`);
  }
  return { summary, historyJobs };
}
function buildHistoryEntry(params) {
  return {
    id: `run_${Date.now()}`,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    mode: params.mode,
    outputDir: params.outputDir,
    summary: params.summary,
    jobs: params.jobs
  };
}
function registerDownloadHandlers() {
  ipcMain.handle(IPC.YOUTUBE_EXTRACT, async (_event, request) => {
    const settings = getSettings();
    const tools = resolveTools(settings);
    if (!tools.ytDlpPath) {
      throw new Error("yt-dlp binary could not be resolved.");
    }
    return await extractYoutubeJobs({
      ytDlpPath: tools.ytDlpPath,
      url: request.url,
      targetExtension: request.targetExtension
    });
  });
  ipcMain.handle(IPC.YOUTUBE_START, async (event, request) => {
    const settings = getSettings();
    const tools = resolveTools(settings);
    if (!tools.ytDlpPath) {
      throw new Error("yt-dlp binary could not be resolved.");
    }
    if (!tools.ffmpegPath) {
      throw new Error("ffmpeg binary could not be resolved.");
    }
    await promises.mkdir(request.outputDir, { recursive: true });
    const preflight = await resolveOutputPaths(
      event,
      request.jobs.map((job) => ({
        jobId: job.jobId,
        label: job.label,
        outputNameSource: `${job.title}${job.targetExtension}`,
        targetExtension: job.targetExtension
      })),
      request.outputDir,
      request.conflictPolicy
    );
    const controller = beginRun(request.runId);
    void (async () => {
      try {
        const sendStatus = (payload) => {
          emitConversionEvent(event, {
            kind: "status",
            runId: request.runId,
            ...payload
          });
        };
        const sendLog = (message) => {
          const payload = {
            kind: "log",
            runId: request.runId,
            message
          };
          emitConversionEvent(event, payload);
        };
        const result = await runYoutubeConversion({
          runId: request.runId,
          jobs: request.jobs,
          outputDir: request.outputDir,
          ytDlpPath: tools.ytDlpPath,
          ffmpegPath: tools.ffmpegPath,
          resolvedOutputs: preflight.outputs,
          signal: controller.signal,
          onStatus: sendStatus,
          onLog: sendLog
        });
        result.summary.renamed = preflight.renamed;
        result.summary.overwritten = preflight.overwritten;
        result.summary.skipped_existing = preflight.skippedExisting;
        const donePayload = {
          kind: "done",
          runId: request.runId,
          summary: result.summary,
          jobs: result.historyJobs,
          mode: "youtube",
          outputDir: request.outputDir
        };
        emitConversionEvent(event, donePayload);
        appendHistory(
          buildHistoryEntry({
            mode: "youtube",
            outputDir: request.outputDir,
            summary: result.summary,
            jobs: result.historyJobs
          })
        );
        if (settings.open_folder_on_complete) {
          void shell.openPath(request.outputDir);
        }
      } catch (error) {
        const payload = {
          kind: "log",
          runId: request.runId,
          message: error instanceof Error ? error.message : "YouTube conversion failed unexpectedly."
        };
        emitConversionEvent(event, payload);
        emitConversionEvent(event, {
          kind: "done",
          runId: request.runId,
          summary: {
            converted: 0,
            converted_copy: 0,
            converted_fallback: 0,
            skipped: 0,
            failed: request.jobs.length,
            canceled: 0,
            renamed: 0,
            overwritten: 0,
            skipped_existing: 0
          },
          jobs: [],
          mode: "youtube",
          outputDir: request.outputDir
        });
      } finally {
        finishRun(request.runId);
      }
    })();
    return { accepted: true };
  });
}
function registerSettingsHandlers() {
  ipcMain.handle(IPC.SETTINGS_GET, async () => {
    return getSettings();
  });
  ipcMain.handle(IPC.SETTINGS_SAVE, async (_event, patch) => {
    return saveSettings(patch);
  });
  ipcMain.handle(IPC.HISTORY_GET, async () => {
    return getHistory();
  });
  ipcMain.handle(IPC.HISTORY_CLEAR, async () => {
    clearHistory();
  });
  ipcMain.handle(IPC.OPEN_PATH, async (_event, pathValue) => {
    if (!pathValue) {
      return false;
    }
    const result = await shell.openPath(pathValue);
    return result.length === 0;
  });
  ipcMain.handle(IPC.WINDOW_MINIMIZE, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    owner == null ? void 0 : owner.minimize();
  });
  ipcMain.handle(IPC.WINDOW_MAXIMIZE_TOGGLE, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner) {
      return;
    }
    if (owner.isMaximized()) {
      owner.unmaximize();
    } else {
      owner.maximize();
    }
  });
  ipcMain.handle(IPC.WINDOW_IS_MAXIMIZED, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    return (owner == null ? void 0 : owner.isMaximized()) ?? false;
  });
  ipcMain.handle(IPC.WINDOW_CLOSE, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    owner == null ? void 0 : owner.close();
  });
}
let handlersRegistered = false;
function registerIpcHandlers() {
  if (handlersRegistered) {
    return;
  }
  registerSettingsHandlers();
  registerConversionHandlers();
  registerDownloadHandlers();
  handlersRegistered = true;
}
const __dirname$1 = path.dirname(fileURLToPath(import.meta.url));
process.env.APP_ROOT = path.join(__dirname$1, "..");
const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
const MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "public") : RENDERER_DIST;
let win;
function createWindow() {
  const publicPath = process.env.VITE_PUBLIC ?? process.env.APP_ROOT ?? __dirname$1;
  const iconPath = path.join(publicPath, "icon.ico");
  win = new BrowserWindow({
    title: "Convertibrate",
    icon: existsSync(iconPath) ? iconPath : path.join(publicPath, "electron-vite.svg"),
    frame: false,
    titleBarStyle: "hidden",
    minWidth: 980,
    minHeight: 680,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: Boolean(VITE_DEV_SERVER_URL),
      preload: path.join(__dirname$1, "preload.mjs")
    }
  });
  win.setMenuBarVisibility(false);
  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(RENDERER_DIST, "index.html"));
  }
}
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
    win = null;
  }
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
});
export {
  MAIN_DIST,
  RENDERER_DIST,
  VITE_DEV_SERVER_URL
};
