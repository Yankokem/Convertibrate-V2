# 🎬 Convertibrate — Project Structure & Architecture

> Electron + Vue 3 | YouTube to MP3/MP4 Converter | No Database

---

## 📁 Folder Structure

```
Convertibrate/
│
├── bin/                              # Bundled executables (ship with the app)
│   ├── yt-dlp.exe                    # YouTube downloader binary
│   └── ffmpeg.exe                    # Audio/video processing binary
│
├── src/
│   ├── main/                         # Electron main process (Node.js side)
│   │   ├── index.js                  # App entry point, BrowserWindow setup
│   │   ├── ipc/                      # IPC handlers (bridge between main & renderer)
│   │   │   ├── downloadHandler.js    # Handles download requests from renderer
│   │   │   ├── conversionHandler.js  # Handles ffmpeg conversion logic
│   │   │   └── settingsHandler.js    # Reads/writes settings to config file
│   │   ├── services/
│   │   │   ├── ytdlp.service.js      # Wraps yt-dlp.exe calls via child_process
│   │   │   ├── ffmpeg.service.js     # Wraps ffmpeg.exe calls via child_process
│   │   │   └── validator.service.js  # URL validation, format checks
│   │   └── utils/
│   │       ├── pathResolver.js       # Resolves bin/ paths (dev vs prod)
│   │       └── sanitizer.js          # Sanitizes inputs before shell execution
│
│   ├── preload/
│   │   └── index.js                  # Exposes safe IPC API to renderer (contextBridge)
│
│   └── renderer/                     # Vue 3 app (the UI)
│       └── src/
│           ├── main.js               # Vue entry point (createApp)
│           ├── App.vue               # Root component, router-view setup
│           │
│           ├── pages/
│           │   ├── Home.vue          # Main converter page
│           │   ├── History.vue       # Download history (stored in config)
│           │   └── Settings.vue      # Output folder, theme, quality defaults
│           │
│           ├── components/
│           │   ├── layout/
│           │   │   ├── Sidebar.vue       # Navigation sidebar
│           │   │   ├── TitleBar.vue      # Custom frameless window title bar
│           │   │   └── AppLayout.vue     # Root layout wrapper
│           │   │
│           │   ├── converter/
│           │   │   ├── UrlInput.vue      # URL paste field + validation feedback
│           │   │   ├── FormatSelector.vue # MP3 / MP4 toggle
│           │   │   ├── QualityPicker.vue  # Quality dropdown (720p, 1080p, etc.)
│           │   │   ├── DownloadButton.vue # Triggers download
│           │   │   └── ProgressBar.vue    # Real-time download/conversion progress
│           │   │
│           │   ├── history/
│           │   │   ├── HistoryList.vue    # List of past downloads
│           │   │   └── HistoryItem.vue    # Single history entry card
│           │   │
│           │   └── ui/
│           │       ├── Toast.vue          # Notification toasts (success/error)
│           │       ├── Modal.vue          # Reusable modal wrapper
│           │       ├── Spinner.vue        # Loading spinner
│           │       └── Tooltip.vue        # Hover tooltips
│           │
│           ├── composables/               # Vue 3 equivalent of React hooks
│           │   ├── useDownload.js         # Download state + IPC calls
│           │   ├── useSettings.js         # Read/write app settings
│           │   └── useTheme.js            # Theme switching logic
│           │
│           ├── store/
│           │   └── appStore.js            # Pinia global state (no DB needed)
│           │
│           ├── router/
│           │   └── index.js               # Vue Router routes definition
│           │
│           ├── validation/
│           │   ├── urlValidator.js        # YouTube URL format rules
│           │   └── settingsValidator.js   # Settings schema validation
│           │
│           ├── styles/
│           │   ├── globals.css            # Base styles, CSS variables
│           │   ├── themes/
│           │   │   ├── dark.css           # Dark theme variables
│           │   │   └── light.css          # Light theme variables
│           │   └── components/            # Per-component scoped styles (optional)
│           │
│           └── constants/
│               ├── formats.js             # Supported formats & quality options
│               └── ipcEvents.js           # IPC channel name constants
│
├── config/                            # Persisted user data (no DB)
│   ├── settings.json                  # User preferences (auto-generated)
│   └── history.json                   # Download history log (auto-generated)
│
├── public/
│   └── icon.ico                       # App icon
│
├── electron.vite.config.js            # Vite + Electron build config
├── package.json
└── .env                               # Environment variables (dev only)
```

---

## 🧩 Key File Responsibilities

### `src/main/index.js`
- Creates the `BrowserWindow`
- Loads the Vue renderer
- Sets up `frameless` window (if using custom title bar)
- Registers all IPC handlers on app ready

### `src/preload/index.js`
- Uses `contextBridge` to safely expose IPC methods to the renderer
- **Never** exposes Node.js APIs directly — always wrap through here

```js
// Example
contextBridge.exposeInMainWorld('api', {
  download: (url, options) => ipcRenderer.invoke('download:start', url, options),
  onProgress: (callback) => ipcRenderer.on('download:progress', callback),
})
```

### `src/renderer/src/App.vue`
- Root Vue component
- Contains `<router-view />` for page navigation
- Applies theme class on mount via `useTheme` composable

### `src/main/services/ytdlp.service.js`
- Calls `yt-dlp.exe` via `child_process.spawn`
- Streams stdout for real-time progress
- Returns promise that resolves on completion

### `src/main/utils/sanitizer.js`
- Strips shell metacharacters from URLs before passing to `exec`
- Prevents command injection attacks

### `src/renderer/src/store/appStore.js` (Pinia)
- Pinia store — replaces the need for a database in-session
- Tracks: `downloadQueue`, `currentDownload`, `history`, `settings`

```js
// Example Pinia store
import { defineStore } from 'pinia'

export const useAppStore = defineStore('app', {
  state: () => ({
    downloadQueue: [],
    currentDownload: null,
    history: [],
    settings: {}
  }),
  actions: {
    addToQueue(item) { this.downloadQueue.push(item) },
    clearHistory() { this.history = [] }
  }
})
```

---

## 🔒 Security Layer

| Concern | Solution | File |
|---|---|---|
| Command injection | Sanitize URL before shell exec | `sanitizer.js` |
| Node.js exposure | `contextBridge` only — no `nodeIntegration: true` | `preload/index.js` |
| Invalid URLs | Regex validation before any IPC call | `urlValidator.js` |
| Malicious filenames | Sanitize output filenames from yt-dlp metadata | `sanitizer.js` |
| Unintended paths | Restrict output folder to user-chosen directory only | `settingsHandler.js` |
| DevTools in prod | Disable DevTools in production build | `main/index.js` |

### Electron Security Settings (`main/index.js`)
```js
new BrowserWindow({
  webPreferences: {
    nodeIntegration: false,       // NEVER true
    contextIsolation: true,       // ALWAYS true
    sandbox: true,                // Recommended
    preload: path.join(__dirname, 'preload/index.js')
  }
})
```

---

## ✅ Validation Rules

### URL Validation (`urlValidator.js`)
- Must match YouTube URL patterns:
  - `https://www.youtube.com/watch?v=...`
  - `https://youtu.be/...`
  - `https://www.youtube.com/shorts/...`
- Must not be empty
- Must not contain shell-special characters (`; | & $ > <`)

### Settings Validation (`settingsValidator.js`)
- Output folder must be a valid existing path
- Quality must be one of the allowed values
- Format must be `mp3` or `mp4`

---

## 🎨 Theming System

```
styles/
├── globals.css        ← CSS custom properties (variables)
├── themes/
│   ├── dark.css       ← Overrides variables for dark mode
│   └── light.css      ← Overrides variables for light mode
```

Themes are applied by toggling a `data-theme="dark"` attribute on `<html>`. Stored in `settings.json` and loaded on startup via the `useTheme` composable.

```js
// composables/useTheme.js
export function useTheme() {
  const theme = ref(localStorage.getItem('theme') || 'dark')

  const applyTheme = (val) => {
    document.documentElement.setAttribute('data-theme', val)
    localStorage.setItem('theme', val)
  }

  watch(theme, applyTheme, { immediate: true })
  return { theme }
}
```

---

## 💾 Persistence (No DB)

| Data | Storage | Location |
|---|---|---|
| User preferences | JSON file | `config/settings.json` |
| Download history | JSON file | `config/history.json` |
| Current session state | Pinia in-memory | `store/appStore.js` |

Config files are read/written through `settingsHandler.js` in the main process using Node's `fs` module.

---

## 📦 Dependencies

```json
{
  "dependencies": {
    "vue": "^3",
    "vue-router": "^4",
    "pinia": "^2",
    "electron-store": "^8"
  },
  "devDependencies": {
    "electron": "^29",
    "electron-vite": "^2",
    "vite": "^5",
    "@vitejs/plugin-vue": "^5"
  }
}
```

> `electron-store` is optional but makes JSON config management cleaner than raw `fs`.

---

## 🔁 React → Vue 3 Equivalents (Quick Reference)

| React | Vue 3 |
|---|---|
| `useState` | `ref()` / `reactive()` |
| `useEffect` | `watch()` / `onMounted()` |
| Custom hooks | Composables (`use*.js`) |
| Zustand | Pinia |
| React Router | Vue Router |
| `.jsx` files | `.vue` SFC files |
| `props` | `defineProps()` |
| `context` | `provide` / `inject` |

---

## 🚀 Dev Commands

```bash
npm run dev       # Start Electron + Vue in dev mode (hot reload)
npm run build     # Build for production
npm run preview   # Preview production build
```

---

*Last updated: April 2026 | Convertibrate v0.1.0*
