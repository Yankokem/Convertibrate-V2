# Convertibrate

Desktop converter built with Electron + Vue 3 + TypeScript.

Core workflows:
- Local batch video conversion to MP4 with stream-copy compatibility checks and lossless fallback.
- YouTube URL/playlist extraction with MP3/MP4 download queue processing.
- JSON-based settings and history persistence (no database).

## Tech Stack

- Electron (main + preload)
- Vue 3 + TypeScript + Vite
- Pinia + Vue Router
- ffmpeg + ffprobe + yt-dlp via child_process wrappers

## Development

```bash
npm install
npm run dev
```

Quality/build checks:

```bash
npm run typecheck
npm run build -- --dir
```

## Runtime Files

- Binaries: `bin/ffmpeg.exe`, `bin/ffprobe.exe`, `bin/yt-dlp.exe`
- Config: `config/settings.json`, `config/history.json`

## Migration Progress

Status legend: `DONE`, `PARTIAL`, `NOT DONE`

1. `DONE` - Phase 1: Foundation and dependency alignment.
2. `DONE` - Phase 2: Main-process services (ffmpeg/ffprobe/ytdlp + validators + path/sanitizer utilities).
3. `DONE` - Phase 3: Secure IPC contract and preload bridge.
4. `DONE` - Phase 4: Renderer app shell (Pinia, Router, layout, pages).
5. `PARTIAL` - Phase 5: Feature parity UI.
6. Missing/remaining in this phase: drag-and-drop intake parity, startup mode picker dialog parity, and richer per-item ETA details in UI.
7. `PARTIAL` - Phase 6: Packaging and release readiness.
8. Completed in this phase: builder identity/resources configured and unpacked packaging verified.
9. Missing/remaining in this phase: final NSIS installer run was previously interrupted and still needs a clean uninterrupted completion pass.
10. `PARTIAL` - Phase 7: Verification.
11. Completed in this phase: strict typecheck passes and production build with `--dir` passes.
12. Missing/remaining in this phase: full manual behavior parity smoke matrix against the old Python app.
13. `DONE` - Phase 8: Documentation progress tracking in this README.

## Latest Redesign Progress

Status legend: `DONE`, `PARTIAL`, `NOT DONE`

1. `PARTIAL` - Borderless window with custom Min/Max/Close title controls.
2. Implementation is in place (`frame: false`, custom title bar, IPC control handlers).
3. Remaining: one manual runtime UX pass to confirm drag region and max/restore behavior on Windows.
4. `DONE` - Automatic ffmpeg/ffprobe path fill from `bin/` when settings are empty.
5. `DONE` - Tool status + detected paths shown in sidebar, including yt-dlp visibility.
6. `DONE` - File converter and YouTube converter split into separate pages/routes.
7. `DONE` - Independent local and YouTube queues in the store/composable flow.
8. `DONE` - Activity log removed from converter UX.
9. `DONE` - Preview panel removed from converter UX.
10. `DONE` - YouTube format selector compacted.
11. `DONE` - Fallback profile/fallback behavior kept in Settings as global defaults.
12. `DONE` - Slick custom scrollbar styling added for light and dark themes.
13. `PARTIAL` - End-to-end redesign verification.
14. Completed: strict `npm run typecheck` and `npm run build -- --dir` pass.
15. Remaining: final interactive smoke check of local + YouTube conversion flows in the running app.
