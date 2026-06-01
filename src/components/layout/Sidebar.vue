<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from '../../store/appStore'
import { useSettings } from '../../composables/useSettings'

const route = useRoute()
const store = useAppStore()
const { refreshTools } = useSettings()

const workflowLinks = [
  { to: '/converter/local', label: '🎬 Video & Audio' },
  { to: '/converter/youtube', label: '🔴 YouTube Downloader' },
  { to: '/converter/spotify', label: '🟢 Spotify Downloader' },
]

const documentLinks = [
  { to: '/converter/image-converter', label: '🖼️ Image Converter' },
  { to: '/converter/image-to-pdf', label: '📄 Image to PDF' },
  { to: '/converter/word-to-pdf', label: '📝 Word to PDF' },
]

const utilityLinks = [
  { to: '/history', label: '🕒 History' },
  { to: '/settings', label: '⚙️ Settings' },
]

const modeLabel = computed(() => {
  if (route.path === '/converter/local') {
    return 'Local Video/Audio'
  }
  if (route.path === '/converter/youtube') {
    return 'YouTube Downloader'
  }
  if (route.path === '/converter/spotify') {
    return 'Spotify Downloader'
  }
  if (route.path === '/converter/image-converter') {
    return 'Image Converter'
  }
  if (route.path === '/converter/image-to-pdf') {
    return 'Image to PDF'
  }
  if (route.path === '/converter/word-to-pdf') {
    return 'Word to PDF'
  }
  return 'Convertibrate'
})

const toolRows = computed(() => {
  const tools = store.tools
  return [
    {
      label: 'ffmpeg',
      ready: tools?.ffmpegReady ?? false,
      path: tools?.ffmpegPath ?? '',
    },
    {
      label: 'ffprobe',
      ready: tools?.ffprobeReady ?? false,
      path: tools?.ffprobePath ?? '',
    },
    {
      label: 'yt-dlp',
      ready: tools?.ytDlpReady ?? false,
      path: tools?.ytDlpPath ?? '',
    },
  ]
})

const compactPath = (value: string): string => {
  if (!value) {
    return 'missing'
  }

  const parts = value.split(/[/\\]/)
  if (parts.length <= 2) {
    return value
  }

  return `.../${parts.slice(-2).join('/')}`
}

onMounted(async () => {
  await refreshTools()
})
</script>

<template>
  <aside class="sidebar">
    <div class="brand-wrap">
      <h1 class="brand">Convertibrate</h1>
      <p class="mode-pill">{{ modeLabel }}</p>
    </div>

    <RouterLink to="/" class="back-link">
      <span>← Startup Menu</span>
    </RouterLink>

    <div class="nav-groups">
      <div class="nav-group">
        <h3 class="nav-heading">Media Workflows</h3>
        <nav class="nav">
          <RouterLink
            v-for="link in workflowLinks"
            :key="link.to"
            :to="link.to"
            class="nav-link"
            :class="{ active: route.path.startsWith(link.to) }"
          >
            {{ link.label }}
          </RouterLink>
        </nav>
      </div>

      <div class="nav-group">
        <h3 class="nav-heading">Document & Image</h3>
        <nav class="nav">
          <RouterLink
            v-for="link in documentLinks"
            :key="link.to"
            :to="link.to"
            class="nav-link"
            :class="{ active: route.path.startsWith(link.to) }"
          >
            {{ link.label }}
          </RouterLink>
        </nav>
      </div>

      <div class="nav-group">
        <h3 class="nav-heading">Utilities</h3>
        <nav class="nav">
          <RouterLink
            v-for="link in utilityLinks"
            :key="link.to"
            :to="link.to"
            class="nav-link"
            :class="{ active: route.path.startsWith(link.to) }"
          >
            {{ link.label }}
          </RouterLink>
        </nav>
      </div>
    </div>

    <section class="tools">
      <header class="tools-head">
        <span>Auto Tools</span>
        <button type="button" class="refresh" @click="refreshTools">Refresh</button>
      </header>

      <div v-for="tool in toolRows" :key="tool.label" class="tool-row">
        <span class="dot" :class="{ ready: tool.ready }" />
        <div class="tool-meta">
          <strong>{{ tool.label }}</strong>
          <small :title="tool.path || 'Not detected'">{{ compactPath(tool.path) }}</small>
        </div>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.sidebar {
  display: grid;
  gap: 1rem;
  grid-template-rows: auto auto 1fr auto;
  min-height: 100%;
  max-height: 100vh;
  padding: 1.25rem;
  border-right: 1px solid var(--line);
  background: linear-gradient(180deg, var(--panel-2), var(--panel));
  overflow-y: auto;
}

.brand-wrap {
  display: grid;
  gap: 0.35rem;
}

.brand {
  margin: 0;
  font-size: 1.35rem;
  letter-spacing: 0.03em;
  color: var(--ink);
}

.mode-pill {
  margin: 0;
  width: fit-content;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.back-link {
  display: flex;
  align-items: center;
  text-decoration: none;
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--accent);
  padding: 0.4rem 0.6rem;
  border: 1px dashed var(--accent);
  border-radius: 8px;
  background: rgba(44, 165, 141, 0.06);
  transition: all 0.2s ease;
}

.back-link:hover {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.nav-groups {
  display: grid;
  gap: 1rem;
}

.nav-group {
  display: grid;
  gap: 0.35rem;
}

.nav-heading {
  margin: 0 0 0.15rem 0.4rem;
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--muted);
}

.nav {
  display: grid;
  gap: 0.3rem;
}

.nav-link {
  display: block;
  text-decoration: none;
  color: var(--muted);
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  font-size: 0.9rem;
  transition: background-color 0.2s ease, color 0.2s ease;
}

.nav-link:hover {
  background: var(--hover);
  color: var(--ink);
}

.nav-link.active {
  background: var(--accent);
  color: var(--accent-ink-strong);
}

.tools {
  display: grid;
  gap: 0.45rem;
  border-top: 1px solid var(--line);
  padding-top: 0.7rem;
}

.tools-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
  color: var(--muted);
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.refresh {
  padding: 0.2rem 0.45rem;
  font-size: 0.74rem;
  min-height: 1.5rem;
}

.tool-row {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.45rem;
  align-items: start;
}

.dot {
  width: 0.54rem;
  height: 0.54rem;
  margin-top: 0.24rem;
  border-radius: 999px;
  background: #d64545;
  box-shadow: 0 0 0 2px color-mix(in srgb, #d64545 25%, transparent);
}

.dot.ready {
  background: #2ba86f;
  box-shadow: 0 0 0 2px color-mix(in srgb, #2ba86f 25%, transparent);
}

.tool-meta {
  display: grid;
  gap: 0.08rem;
}

.tool-meta strong {
  font-size: 0.8rem;
  color: var(--ink);
}

.tool-meta small {
  color: var(--muted);
  font-size: 0.74rem;
}
</style>

