<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from '../../store/appStore'
import { useSettings } from '../../composables/useSettings'

const route = useRoute()
const store = useAppStore()
const { refreshTools } = useSettings()

const links = [
  { to: '/converter/local', label: 'File Converter' },
  { to: '/converter/youtube', label: 'YouTube Converter' },
  { to: '/history', label: 'History' },
  { to: '/settings', label: 'Settings' },
]

const modeLabel = computed(() => (store.mode === 'local' ? 'Local Mode' : 'YouTube Mode'))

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
    <h1 class="brand">Convertibrate</h1>
    <p class="mode-pill">{{ modeLabel }}</p>

    <nav class="nav">
      <RouterLink
        v-for="link in links"
        :key="link.to"
        :to="link.to"
        class="nav-link"
        :class="{ active: route.path.startsWith(link.to) }"
      >
        {{ link.label }}
      </RouterLink>
    </nav>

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
  align-content: start;
  min-height: 100%;
  padding: 1.25rem;
  border-right: 1px solid var(--line);
  background: linear-gradient(180deg, var(--panel-2), var(--panel));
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

.nav {
  display: grid;
  gap: 0.4rem;
}

.nav-link {
  display: block;
  text-decoration: none;
  color: var(--muted);
  padding: 0.55rem 0.7rem;
  border-radius: 10px;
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
